import { fileURLToPath } from "node:url";
import ts from "typescript";

const loggerFile = fileURLToPath(new URL("../src/server/lib/logger.ts", import.meta.url)).replaceAll("\\", "/");

function signatureResolver(context) {
  const { program, esTreeNodeToTSNodeMap } = context.sourceCode.parserServices;
  const checker = program.getTypeChecker();
  return (node) => checker.getResolvedSignature(esTreeNodeToTSNodeMap.get(node))?.declaration;
}

function literalText(node, interpolation) {
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type !== "TemplateLiteral") return undefined;
  if (node.expressions.length && interpolation === undefined) return undefined;
  return node.quasis.map((part) => part.value.cooked).join(interpolation);
}

export const workerLogEvent = {
  meta: {
    type: "problem",
    messages: { event: "Use a stable lowercase snake_case string literal for the Worker log event." },
  },
  create(context) {
    const declarationOf = signatureResolver(context);
    return {
      CallExpression(node) {
        const declaration = declarationOf(node);
        if (!declaration || declaration.getSourceFile().fileName !== loggerFile) return;
        // createRequestId is also exported by this module. Only logger methods emit events.
        if (!ts.isPropertyAssignment(declaration.parent) && !ts.isMethodDeclaration(declaration)) return;
        const event = literalText(node.arguments[0]);
        if (!event || event.length < 3 || event.length > 64 || !/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/u.test(event)) {
          context.report({ node: node.arguments[0] ?? node, messageId: "event" });
        }
      },
    };
  },
};

// Keep quoted values and identifiers intact so their semicolons cannot start statements.
const sqlTokens = /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[[^\]]*\]|[a-z_][\w$]*|\S/giu;
const ddl = new Set(["CREATE", "ALTER", "DROP"]);
const transaction = new Set(["BEGIN", "COMMIT"]);

function sqlViolation(text) {
  let start = true;
  for (const [token] of text.matchAll(sqlTokens)) {
    if (token.startsWith("--") || token.startsWith("/*")) continue;
    if (start && ddl.has(token.toUpperCase())) return "ddl";
    if (start && transaction.has(token.toUpperCase())) return "transaction";
    start = token === ";";
  }
}

function isSqlEntry(declaration) {
  const file = declaration.getSourceFile().fileName;
  const name = declaration.name?.getText();
  if (file.endsWith("/server/worker-configuration.d.ts")) {
    return ["D1Database", "D1DatabaseSession"].includes(declaration.parent.name?.text) &&
      ["exec", "prepare"].includes(name);
  }
  if (file.endsWith("/drizzle-orm/sql/sql.d.ts")) return name === "sql" || name === "raw";
  return file.endsWith("/drizzle-orm/sqlite-core/db.d.ts") && ["run", "all", "get", "values"].includes(name);
}

export const workerSql = {
  meta: {
    type: "problem",
    messages: {
      ddl: "Put DDL in a migration.",
      transaction: "Use a D1 batch with conditional DML for atomic writes.",
    },
  },
  create(context) {
    const declarationOf = signatureResolver(context);
    return {
      "CallExpression, TaggedTemplateExpression"(node) {
        const argument = node.type === "TaggedTemplateExpression" ? node.quasi : node.arguments[0];
        if (!argument) return;
        const declaration = declarationOf(node);
        if (!declaration || !isSqlEntry(declaration)) return;
        let text = literalText(argument, "?");
        if (text === undefined) {
          const type = context.sourceCode.parserServices.getTypeAtLocation(argument);
          if (!type.isStringLiteral()) return;
          text = type.value;
        }
        const messageId = sqlViolation(text);
        if (messageId) context.report({ node: argument, messageId });
      },
    };
  },
};
