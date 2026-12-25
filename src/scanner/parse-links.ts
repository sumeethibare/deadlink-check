import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import type { DiscoveredLink, LinkClassification } from "../config/types.js";
import { buildLineIndex, offsetToLocation } from "./source-locations.js";

export interface ParseLinksOptions {
  linkComponents?: readonly string[];
}

const DEFAULT_LINK_COMPONENTS = new Set(["a", "Link", "NavLink"]);

export function classifyLink(raw: string, isDynamic = false): LinkClassification {
  if (isDynamic) return "dynamic";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("#")) return "hash";
  if (trimmed.startsWith("//")) return "external";
  if (/^https?:\/\//i.test(trimmed)) return "external";
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return "protocol";
  if (trimmed.startsWith("/")) return "internal-absolute";
  return "internal-relative";
}

function getScriptKind(filePath: string): ts.ScriptKind {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".tsx":
      return ts.ScriptKind.TSX;
    case ".jsx":
      return ts.ScriptKind.JSX;
    case ".ts":
    case ".mts":
    case ".cts":
      return ts.ScriptKind.TS;
    case ".js":
    case ".mjs":
    case ".cjs":
    default:
      return ts.ScriptKind.JS;
  }
}

function getTagBaseName(tagName: ts.JsxTagNameExpression): string {
  if (ts.isIdentifier(tagName)) {
    return tagName.text;
  }
  if (ts.isPropertyAccessExpression(tagName)) {
    return tagName.name.text;
  }
  return tagName.getText();
}

function getAllowedAttributes(tagName: string): Set<string> {
  if (tagName === "a") {
    return new Set(["href"]);
  }
  return new Set(["href", "to"]);
}

function parseJsxTsLinks(
  filePath: string,
  content: string,
  customComponents: readonly string[],
): DiscoveredLink[] {
  const allowedTags = new Set([...DEFAULT_LINK_COMPONENTS, ...customComponents]);
  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
    getScriptKind(filePath),
  );

  const links: DiscoveredLink[] = [];

  function inspectAttributes(
    tagName: string,
    attributes: ts.JsxAttributes,
  ): void {
    const allowedAttrs = getAllowedAttributes(tagName);
    for (const prop of attributes.properties) {
      if (!ts.isJsxAttribute(prop)) continue;
      const attrName = prop.name.getText(sourceFile);
      if (!allowedAttrs.has(attrName)) continue;

      const init = prop.initializer;
      if (!init) continue;

      const startPos = init.getStart(sourceFile);
      const { line, character } = sourceFile.getLineAndCharacterOfPosition(startPos);

      if (ts.isStringLiteral(init)) {
        const raw = init.text;
        links.push({
          raw,
          file: filePath,
          line: line + 1,
          column: character + 1,
          kind: classifyLink(raw, false),
          tag: tagName,
          attribute: attrName,
        });
      } else if (ts.isJsxExpression(init)) {
        const expr = init.expression;
        if (!expr) continue;

        if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
          const raw = expr.text;
          links.push({
            raw,
            file: filePath,
            line: line + 1,
            column: character + 1,
            kind: classifyLink(raw, false),
            tag: tagName,
            attribute: attrName,
          });
        } else {
          // Any dynamic expression (template literal with ${}, identifier, call, ternary, etc.)
          const rawExpr = expr.getText(sourceFile);
          links.push({
            raw: rawExpr,
            file: filePath,
            line: line + 1,
            column: character + 1,
            kind: "dynamic",
            tag: tagName,
            attribute: attrName,
            dynamic: true,
          });
        }
      }
    }
  }

  function visit(node: ts.Node): void {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const fullName = node.tagName.getText(sourceFile);
      const baseName = getTagBaseName(node.tagName);
      if (allowedTags.has(fullName) || allowedTags.has(baseName)) {
        inspectAttributes(allowedTags.has(fullName) ? fullName : baseName, node.attributes);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return links;
}

/**
 * Replaces characters in a matched span with spaces while keeping newlines
 * so that character offsets (line/column) remain completely accurate.
 */
function blankPreservingNewlines(input: string, regex: RegExp): string {
  return input.replace(regex, (match) => match.replace(/[^\r\n]/g, " "));
}

function parseTagHrefAttributes(
  filePath: string,
  maskedContent: string,
  rawContent: string,
  lineStarts: number[],
  allowedTags: Set<string>,
  allowToAttr: boolean,
): DiscoveredLink[] {
  const links: DiscoveredLink[] = [];
  const tagNames = [...allowedTags].map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const tagRegex = new RegExp(`<(${tagNames.join("|")})\\b((?:"[^"]*"|'[^']*'|[^>"'])*)>`, "gi");

  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = tagRegex.exec(maskedContent)) !== null) {
    const tagName = tagMatch[1] ?? "";
    const attrsText = tagMatch[2] ?? "";
    const attrsStartOffset = tagMatch.index + 1 + tagName.length;
    const isAnchor = tagName.toLowerCase() === "a" || tagName.toLowerCase() === "area";

    const attrPattern =
      allowToAttr && !isAnchor
        ? /(?<=^|\s)(href|to)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^}]*)\})/gi
        : /(?<=^|\s)(href)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^}]*)\})/gi;

    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrPattern.exec(attrsText)) !== null) {
      const attrName = (attrMatch[1] ?? "href").toLowerCase();
      const doubleQuoted = attrMatch[2];
      const singleQuoted = attrMatch[3];
      const braced = attrMatch[4];
      const offset = attrsStartOffset + attrMatch.index;
      const loc = offsetToLocation(lineStarts, offset);

      if (braced !== undefined) {
        const trimmed = braced.trim();
        const litMatch = /^(['"`])((?:\\.|(?!\1)[^\\])*)\1$/.exec(trimmed);
        if (litMatch && (litMatch[1] !== "`" || !trimmed.includes("${"))) {
          const val = litMatch[2] ?? "";
          links.push({
            raw: val,
            file: filePath,
            line: loc.line,
            column: loc.column,
            kind: classifyLink(val, false),
            tag: tagName,
            attribute: attrName,
          });
        } else {
          links.push({
            raw: trimmed,
            file: filePath,
            line: loc.line,
            column: loc.column,
            kind: "dynamic",
            tag: tagName,
            attribute: attrName,
            dynamic: true,
          });
        }
      } else {
        // Recover raw value from original content just in case (identical since not masked).
        const val = doubleQuoted ?? singleQuoted ?? "";
        void rawContent;
        links.push({
          raw: val,
          file: filePath,
          line: loc.line,
          column: loc.column,
          kind: classifyLink(val, false),
          tag: tagName,
          attribute: attrName,
        });
      }
    }
  }

  return links;
}

function parseHtmlLinks(filePath: string, content: string): DiscoveredLink[] {
  const lineStarts = buildLineIndex(content);
  let masked = blankPreservingNewlines(content, /<!--[\s\S]*?-->/g);
  masked = blankPreservingNewlines(masked, /<script\b[^>]*>[\s\S]*?<\/script>/gi);
  masked = blankPreservingNewlines(masked, /<style\b[^>]*>[\s\S]*?<\/style>/gi);

  return parseTagHrefAttributes(
    filePath,
    masked,
    content,
    lineStarts,
    new Set(["a", "area"]),
    false,
  );
}

function blankMarkdownCode(content: string): string {
  // First blank fenced code blocks (``` or ~~~) preserving newlines and line lengths.
  const lines = content.split(/(\r?\n)/);
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;

  for (let i = 0; i < lines.length; i += 2) {
    const line = lines[i] ?? "";
    const trimmed = line.trimStart();
    if (!inFence) {
      const openMatch = /^(`{3,}|~{3,})/.exec(trimmed);
      if (openMatch && openMatch[1]) {
        inFence = true;
        fenceChar = openMatch[1][0] ?? "`";
        fenceLen = openMatch[1].length;
        lines[i] = " ".repeat(line.length);
      }
    } else {
      const closeMatch = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`).exec(trimmed);
      lines[i] = " ".repeat(line.length);
      if (closeMatch) {
        inFence = false;
      }
    }
  }

  let masked = lines.join("");
  // Blank HTML comments.
  masked = blankPreservingNewlines(masked, /<!--[\s\S]*?-->/g);
  // Blank inline code spans (`...`, ``...``).
  masked = masked.replace(/(`+)([^\r\n]*?)\1/g, (match) => " ".repeat(match.length));
  return masked;
}

function extractMarkdownDestination(rawDest: string): string {
  const trimmed = rawDest.trim();
  if (trimmed.startsWith("<")) {
    const closeIdx = trimmed.indexOf(">");
    if (closeIdx > 0) {
      return trimmed.slice(1, closeIdx);
    }
  }
  // Remove optional title: /path "title", /path 'title', or /path (title)
  const spaceMatch = /^(\S+)\s+["'(]/.exec(trimmed);
  const dest = spaceMatch && spaceMatch[1] ? spaceMatch[1] : trimmed;
  return dest.replace(/\\([()])/g, "$1");
}

function scanMarkdownInlineLinks(
  filePath: string,
  masked: string,
  lineStarts: number[],
): DiscoveredLink[] {
  const links: DiscoveredLink[] = [];
  // Match opening [text]( excluding images ![alt](
  const openRegex = /(?<!!)\[([^\]]*)\]\(/g;

  let match: RegExpExecArray | null;
  while ((match = openRegex.exec(masked)) !== null) {
    const startIdx = match.index + match[0].length;
    let i = startIdx;
    let inAngle = false;
    let titleQuote: string | null = null;
    let parenDepth = 0;
    let seenNonSpace = false;
    let seenSpaceAfterDest = false;
    let closeIdx = -1;

    while (i < masked.length) {
      const ch = masked[i] ?? "";
      if (ch === "\n" || ch === "\r") break;

      if (ch === "\\") {
        i += 2;
        seenNonSpace = true;
        continue;
      }

      if (inAngle) {
        if (ch === ">") {
          inAngle = false;
          seenNonSpace = true;
        }
        i += 1;
        continue;
      }

      if (titleQuote) {
        if (ch === titleQuote) {
          titleQuote = null;
        }
        i += 1;
        continue;
      }

      if (!seenNonSpace && (ch === " " || ch === "\t")) {
        i += 1;
        continue;
      }

      if (!seenNonSpace && ch === "<") {
        inAngle = true;
        i += 1;
        continue;
      }

      if (seenSpaceAfterDest && (ch === '"' || ch === "'")) {
        titleQuote = ch;
        i += 1;
        continue;
      }

      if (ch === "(") {
        parenDepth += 1;
      } else if (ch === ")") {
        if (parenDepth === 0) {
          closeIdx = i;
          break;
        }
        parenDepth -= 1;
      } else if (ch === " " || ch === "\t") {
        if (seenNonSpace) seenSpaceAfterDest = true;
      } else {
        seenNonSpace = true;
      }

      i += 1;
    }

    if (closeIdx === -1) continue;

    const rawDest = masked.slice(startIdx, closeIdx);
    const target = extractMarkdownDestination(rawDest);
    const loc = offsetToLocation(lineStarts, match.index);
    links.push({
      raw: target,
      file: filePath,
      line: loc.line,
      column: loc.column,
      kind: classifyLink(target, false),
      tag: "md-link",
      attribute: "href",
    });
    openRegex.lastIndex = closeIdx + 1;
  }

  return links;
}

function normalizeRefLabel(label: string): string {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

function scanMarkdownReferenceLinks(
  filePath: string,
  masked: string,
  lineStarts: number[],
): DiscoveredLink[] {
  const definitions = new Map<string, { target: string; offset: number }>();
  const defRegex = /^[ \t]{0,3}\[(?!\^)([^\]]+)\]:[ \t]*([^\r\n]+)$/gm;

  let defMatch: RegExpExecArray | null;
  while ((defMatch = defRegex.exec(masked)) !== null) {
    const label = normalizeRefLabel(defMatch[1] ?? "");
    const rawRest = (defMatch[2] ?? "").trim();
    if (!label || !rawRest || definitions.has(label)) continue;
    const target = extractMarkdownDestination(rawRest);
    if (!target) continue;
    definitions.set(label, { target, offset: defMatch.index });
  }

  if (definitions.size === 0) return [];

  const referenced = new Set<string>();
  const fullRefRegex = /(?<!!)\[[^\]]+\]\[([^\]]+)\]/g;
  const collapsedRefRegex = /(?<!!)\[([^\]]+)\]\[\]/g;
  const shortcutRefRegex = /(?<![!\]])\[([^\[\]]+)\](?!\s*[\[:\(])/g;

  for (const regex of [fullRefRegex, collapsedRefRegex, shortcutRefRegex]) {
    let refMatch: RegExpExecArray | null;
    while ((refMatch = regex.exec(masked)) !== null) {
      referenced.add(normalizeRefLabel(refMatch[1] ?? ""));
    }
  }

  const links: DiscoveredLink[] = [];
  for (const [label, def] of definitions.entries()) {
    if (!referenced.has(label)) continue;
    const loc = offsetToLocation(lineStarts, def.offset);
    links.push({
      raw: def.target,
      file: filePath,
      line: loc.line,
      column: loc.column,
      kind: classifyLink(def.target, false),
      tag: "md-ref-link",
      attribute: "href",
    });
  }

  return links;
}

function parseMarkdownLinks(
  filePath: string,
  content: string,
  isMdx: boolean,
  customComponents: readonly string[],
): DiscoveredLink[] {
  const lineStarts = buildLineIndex(content);
  const masked = blankMarkdownCode(content);
  const links: DiscoveredLink[] = [];

  links.push(...scanMarkdownInlineLinks(filePath, masked, lineStarts));
  links.push(...scanMarkdownReferenceLinks(filePath, masked, lineStarts));

  // In MDX (and Markdown containing raw anchor HTML), also capture <a href="..."> and link components.
  const allowedTags = isMdx
    ? new Set(["a", "area", "Link", "NavLink", ...customComponents])
    : new Set(["a", "area"]);
  links.push(...parseTagHrefAttributes(filePath, masked, content, lineStarts, allowedTags, isMdx));

  links.sort((a, b) => a.line - b.line || a.column - b.column);
  return links;
}

export function parseLinksFromContent(
  filePath: string,
  content: string,
  options: ParseLinksOptions = {},
): DiscoveredLink[] {
  const ext = path.extname(filePath).toLowerCase();
  const customComponents = options.linkComponents ?? [];

  if (ext === ".html" || ext === ".htm") {
    return parseHtmlLinks(filePath, content);
  }
  if (ext === ".md") {
    return parseMarkdownLinks(filePath, content, false, customComponents);
  }
  if (ext === ".mdx") {
    return parseMarkdownLinks(filePath, content, true, customComponents);
  }
  return parseJsxTsLinks(filePath, content, customComponents);
}

export function parseLinks(
  filePath: string,
  options: ParseLinksOptions = {},
): DiscoveredLink[] {
  const content = fs.readFileSync(filePath, "utf8");
  return parseLinksFromContent(filePath, content, options);
}
