import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { posix } from "node:path";

const markdown = /\.(?:md|mdx)$/iu;
// Inline links and images, reference definitions (excluding footnotes), and
// HTML links/media attributes. The prose pass removes code before matching.
const destination =
  /\[(?:[^\]\n[]|\[[^\]\n[]*\])*\]\(\s*(<[^>\n]+>|(?:[^\s()\\]|\\[\\()]|\([^()\s]*\))+)(?=\s|\))|^ {0,3}\[(?!\^)[^\]\n]+\]:\s*(<[^>\n]+>|\S+)|<(?:a|img|source)\b[^>]*?\s(?:href|src)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))/gimu;

function maskCodeSpans(line) {
  return line.replace(/(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)/gu, (span) =>
    " ".repeat(span.length),
  );
}

function proseLines(text) {
  let fence;
  let inComment = false;
  let inIndentedCode = false;
  let followsBlank = true;
  let listIndent = 0;
  return text.split(/\r?\n/u).map((raw) => {
    const quote = /^(?: {0,3}>[ \t]?)+/u.exec(raw)?.[0] ?? "";
    const depth = quote.split(">").length - 1;
    let line = raw.slice(quote.length);
    if (listIndent && line.trim() && line.search(/\S/u) < listIndent) {
      if (fence?.inList) fence = undefined;
      listIndent = 0;
    }
    if (listIndent) line = line.slice(listIndent);
    if (!fence && !inComment) {
      const item = /^ {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]{1,4}(?=\S)/u.exec(
        line,
      )?.[0];
      if (item) {
        listIndent += item.length;
        line = line.slice(item.length);
      }
    }
    const marker = /^ {0,3}(`{3,}|~{3,})/u.exec(line)?.[1];
    if (fence && depth < fence.depth && raw.trim()) fence = undefined;
    if (fence) {
      if (
        depth === fence.depth &&
        marker?.[0] === fence.marker[0] &&
        marker.length >= fence.marker.length &&
        line.trim() === marker
      )
        fence = undefined;
      return "";
    }
    if (!inComment && marker) {
      fence = { marker, depth, inList: listIndent > 0 };
      followsBlank = true;
      return "";
    }
    if (
      !inComment &&
      /^(?: {4}|\t)/u.test(line) &&
      (inIndentedCode || followsBlank)
    ) {
      inIndentedCode = true;
      return "";
    }
    if (line.trim()) inIndentedCode = false;
    followsBlank = !line.trim();

    if (inComment) {
      const end = line.indexOf("-->");
      if (end < 0) return "";
      inComment = false;
      line = line.slice(end + 3);
    }
    let visible = "";
    for (;;) {
      const start = maskCodeSpans(line).indexOf("<!--");
      if (start < 0) return visible + line;
      visible += line.slice(0, start);
      const end = line.indexOf("-->", start + 4);
      if (end < 0) {
        inComment = true;
        return visible;
      }
      line = line.slice(end + 3);
    }
  });
}

function anchors(lines) {
  const ids = new Set();
  const headingIds = new Set();
  for (const [index, line] of lines.entries()) {
    for (const match of maskCodeSpans(line).matchAll(
      /<[a-z][^>]*?\s(?:id|name)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))/giu,
    )) {
      ids.add(match[1] ?? match[2] ?? match[3]);
    }
    const title =
      /^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?\s*$/u.exec(line)?.[1] ??
      (/^ {0,3}(?:=+|-+)\s*$/u.test(line)
        ? lines[index - 1]?.trim()
        : undefined);
    if (!title) continue;
    const slug = title
      .replace(/!?\[([^\]]+)\]\([^)]+\)/gu, "$1")
      .replace(/<[^>]+>/gu, "")
      .replace(/(^|[\s(])(_{1,2})(?=\S)(.*?\S)\2(?=$|[\s).,!?:;])/gu, "$1$3")
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}_\- ]/gu, "")
      .replaceAll(" ", "-");
    let id = slug;
    for (let suffix = 1; headingIds.has(id); suffix++) id = `${slug}-${suffix}`;
    headingIds.add(id);
  }
  return new Set([...ids, ...headingIds]);
}

// Check the tracked tree so an ignored/generated file cannot repair a broken
// link in CI. Scan surviving sources too: a deletion can break an unchanged file.
const index = execFileSync("git", ["ls-files", "--stage", "-z"], {
  encoding: "utf8",
});
const files = new Map();
const directories = new Set(["."]);
for (const entry of index.split("\0").filter(Boolean)) {
  const separator = entry.indexOf("\t");
  const path = entry.slice(separator + 1);
  files.set(path, entry.startsWith("100"));
  for (
    let folder = posix.dirname(path);
    !directories.has(folder);
    folder = posix.dirname(folder)
  ) {
    directories.add(folder);
  }
}
const sources = new Map(
  [...files]
    .filter(([file, regular]) => regular && markdown.test(file))
    .map(([file]) => {
      const lines = proseLines(readFileSync(file, "utf8"));
      return [file, { lines, anchors: anchors(lines) }];
    }),
);

let checked = 0;
let errors = 0;
for (const [source, { lines }] of sources) {
  const prose = lines
    .map((line) => maskCodeSpans(line).replace(/\\([\\[\]])/gu, " "))
    .join("\n");
  for (const match of prose.matchAll(destination)) {
    const link = match
      .slice(1)
      .find((value) => value !== undefined)
      .replace(/^<|>$/gu, "")
      .replace(/\\([\\()])/gu, "$1")
      .replaceAll("&amp;", "&");
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/iu.test(link)) continue;
    checked++;
    const [, path, fragment] = /^([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/u.exec(link);
    let problem;
    try {
      const target = path
        ? posix
            .normalize(
              path.startsWith("/")
                ? decodeURIComponent(path.slice(1)) || "."
                : posix.join(posix.dirname(source), decodeURIComponent(path)),
            )
            .replace(/\/$/u, "")
        : source;
      if (!files.has(target) && !directories.has(target)) {
        problem = "target is not tracked";
      } else if (
        fragment &&
        sources.has(target) &&
        !sources.get(target).anchors.has(decodeURIComponent(fragment))
      ) {
        problem = "heading or custom anchor is missing";
      }
    } catch (error) {
      if (!(error instanceof URIError)) throw error;
      problem = "invalid URL encoding";
    }
    if (problem) {
      errors++;
      const line = 1 + (prose.slice(0, match.index).match(/\n/gu)?.length ?? 0);
      console.error(`${source}:${line}: ${problem}: ${link}`);
    }
  }
}
console.log(
  `Checked ${checked} local links in ${sources.size} Markdown documents.`,
);
if (errors) process.exitCode = 1;
