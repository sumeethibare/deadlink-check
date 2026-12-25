import type { LinkClassification, RouteSegment } from "../config/types.js";
import { toPosixPath } from "../scanner/source-locations.js";

/**
 * Splits off query string (?...) and hash fragment (#...) from a URL.
 */
export function stripQueryAndHash(raw: string): string {
  const trimmed = raw.trim();
  const qIdx = trimmed.indexOf("?");
  const hIdx = trimmed.indexOf("#");

  let cut = trimmed.length;
  if (qIdx !== -1 && qIdx < cut) cut = qIdx;
  if (hIdx !== -1 && hIdx < cut) cut = hIdx;
  return trimmed.slice(0, cut);
}

/**
 * Normalizes a local route pathname:
 * - converts backslashes to forward slashes
 * - decodes URI components safely
 * - collapses duplicate slashes
 * - ensures leading slash
 * - removes trailing slash (except root "/")
 */
export function normalizeRoutePath(pathname: string): string {
  let clean = toPosixPath(pathname.trim());
  if (!clean) return "/";

  try {
    clean = decodeURI(clean);
  } catch {
    // Keep raw pathname if percent-encoding is malformed.
  }

  // Collapse repeated slashes.
  clean = clean.replace(/\/+/g, "/");

  if (!clean.startsWith("/")) {
    clean = `/${clean}`;
  }

  if (clean.length > 1 && clean.endsWith("/")) {
    clean = clean.slice(0, -1);
  }

  return clean;
}

/**
 * Normalizes a configured basePath (e.g. "/docs/" -> "/docs", "/" -> "").
 */
export function normalizeBasePath(basePath?: string): string {
  if (!basePath) return "";
  let clean = toPosixPath(basePath.trim());
  if (!clean || clean === "/") return "";
  if (!clean.startsWith("/")) clean = `/${clean}`;
  if (clean.endsWith("/")) clean = clean.slice(0, -1);
  return clean;
}

/**
 * Strips a configured basePath prefix from a normalized pathname.
 */
export function stripBasePath(
  pathname: string,
  basePath?: string,
): { path: string; matched: boolean } {
  const normalizedBase = normalizeBasePath(basePath);
  const normalizedPath = normalizeRoutePath(pathname);

  if (!normalizedBase) {
    return { path: normalizedPath, matched: true };
  }

  if (normalizedPath === normalizedBase) {
    return { path: "/", matched: true };
  }

  if (normalizedPath.startsWith(`${normalizedBase}/`)) {
    return {
      path: normalizeRoutePath(normalizedPath.slice(normalizedBase.length)),
      matched: true,
    };
  }

  return { path: normalizedPath, matched: false };
}

/**
 * Splits a normalized pathname into non-empty path segments.
 */
export function splitPathSegments(pathname: string): string[] {
  const normalized = normalizeRoutePath(pathname);
  if (normalized === "/") return [];
  return normalized.slice(1).split("/").filter(Boolean);
}

/**
 * Parses a route pattern into typed segments supporting both Next.js and
 * React Router / Express syntax:
 * - `[id]` or `:id` -> dynamic
 * - `[...slug]` or `*` -> catch-all
 * - `[[...slug]]` -> optional-catch-all
 */
export function parsePatternSegments(pattern: string): {
  segments: RouteSegment[];
  isDynamic: boolean;
} {
  const rawSegments = splitPathSegments(pattern);
  const segments: RouteSegment[] = [];
  let isDynamic = false;

  for (const seg of rawSegments) {
    if (/^\[\[\.\.\.[^\]]+\]\]$/.test(seg) || /^:[^/]+\*$/.test(seg)) {
      segments.push({ type: "optional-catch-all", value: seg });
      isDynamic = true;
    } else if (/^\[\.\.\.[^\]]+\]$/.test(seg) || seg === "*" || /^:[^/]+\+$/.test(seg)) {
      segments.push({ type: "catch-all", value: seg });
      isDynamic = true;
    } else if (/^\[[^\]]+\]$/.test(seg) || (seg.startsWith(":") && seg.length > 1)) {
      segments.push({ type: "dynamic", value: seg });
      isDynamic = true;
    } else {
      segments.push({ type: "static", value: seg });
    }
  }

  return { segments, isDynamic };
}

/**
 * Joins two route path fragments cleanly with POSIX slashes.
 */
export function joinRoutePaths(parent: string, child: string): string {
  const p = toPosixPath(parent.trim());
  const c = toPosixPath(child.trim());
  if (!c) return normalizeRoutePath(p || "/");
  if (c.startsWith("/")) return normalizeRoutePath(c);
  if (!p || p === "/") return normalizeRoutePath(`/${c}`);
  return normalizeRoutePath(`${p}/${c}`);
}

export function isDynamicLinkKind(kind: LinkClassification): boolean {
  return kind === "dynamic";
}
