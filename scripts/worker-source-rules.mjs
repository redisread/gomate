import { fileURLToPath } from "node:url";
import ts from "typescript";

const loggerFile = fileURLToPath(new URL("../src/server/lib/logger.ts", import.meta.url)).replaceAll("\\", "/");

function signatureResolver(context) {
  const { program, esTreeNodeToTSNodeMap } = context.sourceCode.parserServices;
  const checker = program.getTypeChecker();
  return (node) => checker.getResolvedSignature(esTreeNodeToTSNodeMap.get(node))?.declaration;
}

function eventLiteral(node) {
  if (node?.type === "TSAsExpression") return eventLiteral(node.expression);
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0].value.cooked;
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
        const event = eventLiteral(node.arguments[0]);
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

function expressionViolation(expression, checker) {
  if (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression)) {
    return expressionViolation(expression.expression, checker);
  }
  if (ts.isConditionalExpression(expression)) {
    return expressionViolation(expression.whenTrue, checker) ?? expressionViolation(expression.whenFalse, checker);
  }
  if (ts.isTemplateExpression(expression)) {
    return sqlViolation(expression.head.text + expression.templateSpans.map((span) => `?${span.literal.text}`).join(""));
  }
  const type = checker.getTypeAtLocation(expression);
  if (type.isStringLiteral()) return sqlViolation(type.value);
}

// Inspect one helper body at the SQL boundary. A nested function has its own returns.
function helperViolation(call, checker, program) {
  const declaration = checker.getResolvedSignature(call)?.declaration;
  if (!declaration?.body) return;
  const file = declaration.getSourceFile();
  if (file.isDeclarationFile || program.isSourceFileFromExternalLibrary(file)) return;
  function visit(node) {
    if (ts.isFunctionLike(node)) return;
    if (ts.isReturnStatement(node)) return node.expression && expressionViolation(node.expression, checker);
    return ts.forEachChild(node, visit);
  }
  return ts.isBlock(declaration.body) ? visit(declaration.body) : expressionViolation(declaration.body, checker);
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
    const { program, esTreeNodeToTSNodeMap } = context.sourceCode.parserServices;
    const checker = program.getTypeChecker();
    return {
      "CallExpression, TaggedTemplateExpression"(node) {
        const argument = node.type === "TaggedTemplateExpression" ? node.quasi : node.arguments[0];
        if (!argument) return;
        const declaration = declarationOf(node);
        if (!declaration || !isSqlEntry(declaration)) return;
        const expression = esTreeNodeToTSNodeMap.get(argument);
        const messageId = expressionViolation(expression, checker) ??
          (ts.isCallExpression(expression) && helperViolation(expression, checker, program));
        if (messageId) context.report({ node: argument, messageId });
      },
    };
  },
};
