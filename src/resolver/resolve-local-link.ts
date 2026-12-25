import fs from "node:fs";
import path from "node:path";
import type { DiscoveredLink, RouteEntry, RouteSegment } from "../config/types.js";
import { toPosixPath } from "../scanner/source-locations.js";
import {
  normalizeBasePath,
  normalizeRoutePath,
  splitPathSegments,
  stripBasePath,
  stripQueryAndHash,
} from "./normalize-url.js";

export interface ResolveContext {
  cwd: string;
  routes: readonly RouteEntry[];
  basePath?: string;
  trailingSlash?: boolean | "ignore";
  ignorePaths?: readonly string[];
}

export interface ResolutionResult {
  status: "valid" | "ignored" | "broken";
  normalizedPath: string;
  matchedRoute?: RouteEntry;
  reason?: string;
  suggestion?: string;
}

/**
 * Matches parsed route pattern segments against concrete URL pathname segments.
 */
export function matchPatternToPath(
  patternSegments: readonly RouteSegment[],
  targetSegments: readonly string[],
): boolean {
  function match(pi: number, ti: number): boolean {
    if (pi === patternSegments.length) {
      return ti === targetSegments.length;
    }

    const pSeg = patternSegments[pi];
    if (!pSeg) return false;

    if (pSeg.type === "optional-catch-all") {
      for (let nextTi = ti; nextTi <= targetSegments.length; nextTi += 1) {
        if (match(pi + 1, nextTi)) return true;
      }
      return false;
    }

    if (pSeg.type === "catch-all") {
      for (let nextTi = ti + 1; nextTi <= targetSegments.length; nextTi += 1) {
        if (match(pi + 1, nextTi)) return true;
      }
      return false;
    }

    if (ti >= targetSegments.length) {
      return false;
    }

    const tSeg = targetSegments[ti] ?? "";
    if (pSeg.type === "dynamic") {
      return tSeg.length > 0 && match(pi + 1, ti + 1);
    }

    // static
    return pSeg.value === tSeg && match(pi + 1, ti + 1);
  }

  return match(0, 0);
}

function escapeRegexChar(char: string): string {
  return char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
}

function pathGlobToRegex(pattern: string): RegExp {
  const normalized = toPosixPath(pattern.trim());
  let source = "";
  let i = 0;
  while (i < normalized.length) {
    const ch = normalized[i] ?? "";
    const next = normalized[i + 1];
    if (ch === "*" && next === "*") {
      source += ".*";
      i += 2;
    } else if (ch === "*") {
      source += "[^/]*";
      i += 1;
    } else if (ch === "?") {
      source += "[^/]";
      i += 1;
    } else {
      source += escapeRegexChar(ch);
      i += 1;
    }
  }
  return new RegExp(`^${source}$`);
}

export function isPathIgnored(
  pathname: string,
  ignorePaths: readonly string[] = [],
): boolean {
  const normalized = normalizeRoutePath(pathname);
  for (const rule of ignorePaths) {
    const trimmed = rule.trim();
    if (!trimmed) continue;
    if (trimmed.includes("*") || trimmed.includes("?")) {
      if (pathGlobToRegex(trimmed).test(normalized)) return true;
    } else {
      const normalizedRule = normalizeRoutePath(trimmed);
      if (
        normalized === normalizedRule ||
        (normalizedRule !== "/" && normalized.startsWith(`${normalizedRule}/`))
      ) {
        return true;
      }
    }
  }
  return false;
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);

  for (let j = 0; j <= n; j += 1) {
    prev[j] = j;
  }

  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const del = (prev[j] ?? 0) + 1;
      const ins = (curr[j - 1] ?? 0) + 1;
      const sub = (prev[j - 1] ?? 0) + cost;
      curr[j] = Math.min(del, ins, sub);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[n] ?? Math.max(m, n);
}

/**
 * Finds the closest static route pattern to suggest for a typoed link.
 */
export function findBestSuggestion(
  targetPath: string,
  routes: readonly RouteEntry[],
): string | undefined {
  const normalizedTarget = normalizeRoutePath(targetPath);
  const targetHasExt = /\.[a-zA-Z0-9]+$/.test(path.posix.basename(normalizedTarget));

  const seen = new Set<string>();
  let bestCandidate: string | undefined;
  let bestDistance = Infinity;

  const maxAllowed = Math.max(2, Math.min(5, Math.floor(normalizedTarget.length * 0.35)));

  for (const route of routes) {
    if (route.isDynamic) continue;
    if (route.kind === "asset" && !targetHasExt) continue;
    if (route.pattern === "/" && normalizedTarget.length > 3) continue;
    if (seen.has(route.pattern)) continue;
    seen.add(route.pattern);

    const dist = levenshteinDistance(
      normalizedTarget.toLowerCase(),
      route.pattern.toLowerCase(),
    );

    if (dist > 0 && dist <= maxAllowed && dist < bestDistance) {
      bestDistance = dist;
      bestCandidate = route.pattern;
    }
  }

  return bestCandidate;
}

function getSourceBaseRouteDir(sourceFile: string, cwd: string): string {
  const absFile = path.resolve(sourceFile);
  const absCwd = path.resolve(cwd);
  const relPosix = toPosixPath(path.relative(absCwd, absFile));

  // If file is inside pages/ or app/, strip that prefix to get route-relative base dir.
  const stripped = relPosix
    .replace(/^(?:src\/)?(?:pages|app)\//, "")
    .replace(/\/[^/]*$/, "");

  if (stripped === relPosix.replace(/^(?:src\/)?(?:pages|app)\//, "")) {
    return "/";
  }

  // Filter Next.js route groups / parallel route slots when computing URL dir.
  const parts = stripped
    .split("/")
    .filter(Boolean)
    .filter((seg) => !(seg.startsWith("(") && seg.endsWith(")")) && !seg.startsWith("@"));

  return normalizeRoutePath(`/${parts.join("/")}`);
}

function isWithinDirectory(candidatePath: string, rootDir: string): boolean {
  const rel = path.relative(rootDir, candidatePath);
  if (!rel) return true;
  if (path.isAbsolute(rel)) return false;
  return rel !== ".." && !rel.startsWith(`..${path.sep}`);
}

function resolveRelativeTarget(
  rawWithoutQuery: string,
  link: DiscoveredLink,
  cwd: string,
): { fileExists: boolean; routePath: string } {
  const resolvedCwd = path.resolve(cwd);
  let decoded = toPosixPath(rawWithoutQuery);
  try {
    decoded = toPosixPath(decodeURI(decoded));
  } catch {
    // Keep raw path if percent-encoding is malformed.
  }

  const sourceDir = path.dirname(path.resolve(link.file));
  const resolvedFsPath = path.resolve(sourceDir, decoded);

  // Only probe the filesystem within the project root (prevent path traversal).
  if (isWithinDirectory(resolvedFsPath, resolvedCwd)) {
    // Check direct filesystem existence (useful for Markdown ./other.md, HTML ./about.html, assets).
    if (fs.existsSync(resolvedFsPath)) {
      const stat = fs.statSync(resolvedFsPath);
      if (stat.isFile()) {
        const rel = toPosixPath(path.relative(resolvedCwd, resolvedFsPath));
        return { fileExists: true, routePath: normalizeRoutePath(`/${rel}`) };
      }
      if (stat.isDirectory()) {
        const hasIndex =
          fs.existsSync(path.join(resolvedFsPath, "index.html")) ||
          fs.existsSync(path.join(resolvedFsPath, "index.md")) ||
          fs.existsSync(path.join(resolvedFsPath, "index.mdx")) ||
          fs.existsSync(path.join(resolvedFsPath, "README.md"));
        if (hasIndex) {
          const rel = toPosixPath(path.relative(resolvedCwd, resolvedFsPath));
          return { fileExists: true, routePath: normalizeRoutePath(`/${rel}`) };
        }
      }
    }

    // Also check adding .md/.mdx/.html extension for extensionless relative doc links.
    if (!path.extname(decoded)) {
      for (const ext of [".md", ".mdx", ".html", ".htm"]) {
        const withExt = `${resolvedFsPath}${ext}`;
        if (isWithinDirectory(withExt, resolvedCwd) && fs.existsSync(withExt)) {
          const rel = toPosixPath(path.relative(resolvedCwd, withExt));
          return { fileExists: true, routePath: normalizeRoutePath(`/${rel}`) };
        }
      }
    }
  }

  const baseRouteDir = getSourceBaseRouteDir(link.file, resolvedCwd);
  const joined = path.posix.join(baseRouteDir, decoded);
  return { fileExists: false, routePath: normalizeRoutePath(joined) };
}

function hasFileExtension(pathname: string): boolean {
  const base = path.posix.basename(pathname);
  return /\.[a-zA-Z0-9]{1,8}$/.test(base);
}

export function resolveLocalLink(
  link: DiscoveredLink,
  context: ResolveContext,
): ResolutionResult {
  const rawWithoutQuery = stripQueryAndHash(link.raw);
  const normalizedBase = normalizeBasePath(context.basePath);

  let targetPath: string;

  if (link.kind === "internal-relative") {
    const relative = resolveRelativeTarget(rawWithoutQuery, link, context.cwd);
    if (relative.fileExists) {
      return { status: "valid", normalizedPath: relative.routePath };
    }
    targetPath = relative.routePath;
  } else {
    targetPath = normalizeRoutePath(rawWithoutQuery);
  }

  // Check ignorePaths before and after stripping basePath.
  if (isPathIgnored(targetPath, context.ignorePaths)) {
    return { status: "ignored", normalizedPath: targetPath };
  }

  const stripped = stripBasePath(targetPath, normalizedBase);
  const matchPath = stripped.matched ? stripped.path : targetPath;

  if (stripped.matched && isPathIgnored(matchPath, context.ignorePaths)) {
    return { status: "ignored", normalizedPath: matchPath };
  }

  const targetSegments = splitPathSegments(matchPath);

  let matchedRoute: RouteEntry | undefined;
  for (const route of context.routes) {
    if (matchPatternToPath(route.segments, targetSegments)) {
      matchedRoute = route;
      break;
    }
  }

  // If basePath is set and the raw link was internal-absolute matching a route without basePath,
  // still allow checking matchPath directly (already handled above).
  if (matchedRoute) {
    // Optional strict trailingSlash validation (only when explicitly true or false).
    if (
      (context.trailingSlash === true || context.trailingSlash === false) &&
      link.kind === "internal-absolute" &&
      matchPath !== "/" &&
      matchedRoute.kind !== "asset" &&
      !hasFileExtension(rawWithoutQuery)
    ) {
      const endsWithSlash = rawWithoutQuery.endsWith("/");
      if (context.trailingSlash === true && !endsWithSlash) {
        return {
          status: "broken",
          normalizedPath: matchPath,
          matchedRoute,
          reason: `Missing required trailing slash (trailingSlash: true).`,
          suggestion: `${rawWithoutQuery}/`,
        };
      }
      if (context.trailingSlash === false && endsWithSlash) {
        return {
          status: "broken",
          normalizedPath: matchPath,
          matchedRoute,
          reason: `Unexpected trailing slash (trailingSlash: false).`,
          suggestion: rawWithoutQuery.slice(0, -1),
        };
      }
    }

    return {
      status: "valid",
      normalizedPath: matchPath,
      matchedRoute,
    };
  }

  const suggestion = findBestSuggestion(matchPath, context.routes);
  return {
    status: "broken",
    normalizedPath: matchPath,
    reason: `No matching route or static asset found for "${matchPath}".`,
    suggestion,
  };
}
