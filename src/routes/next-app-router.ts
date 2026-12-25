import fs from "node:fs";
import path from "node:path";
import type { RouteEntry } from "../config/types.js";
import { normalizeRoutePath, parsePatternSegments } from "../resolver/normalize-url.js";

const APP_PAGE_FILES = new Set(["page.js", "page.jsx", "page.ts", "page.tsx", "page.mdx"]);
const APP_ROUTE_FILES = new Set(["route.js", "route.jsx", "route.ts", "route.tsx"]);

function isRouteGroup(segment: string): boolean {
  return segment.startsWith("(") && segment.endsWith(")") && !segment.startsWith("(.)") && !segment.startsWith("(..)") && !segment.startsWith("(...)");
}

function isInterceptingRoute(segment: string): boolean {
  return (
    segment.startsWith("(.)") ||
    segment.startsWith("(..)") ||
    segment.startsWith("(...)")
  );
}

function isParallelRoute(segment: string): boolean {
  return segment.startsWith("@");
}

export function findNextAppDir(cwd: string): string | null {
  const candidates = [path.join(cwd, "src", "app"), path.join(cwd, "app")];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      return candidate;
    }
  }
  return null;
}

export function discoverNextAppRoutes(cwd: string): RouteEntry[] {
  const appDir = findNextAppDir(cwd);
  if (!appDir) return [];

  const routes: RouteEntry[] = [];

  function walk(dir: string, urlSegments: string[]): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        // Private folders (_components) and intercepting routes ((.)photo) are skipped.
        if (entry.name.startsWith("_") || isInterceptingRoute(entry.name)) {
          continue;
        }
        // Route groups ((marketing)) and parallel slots (@modal) do not add URL segments.
        if (isRouteGroup(entry.name) || isParallelRoute(entry.name)) {
          walk(fullPath, urlSegments);
        } else {
          walk(fullPath, [...urlSegments, entry.name]);
        }
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        if (APP_PAGE_FILES.has(lower)) {
          const pattern = normalizeRoutePath(`/${urlSegments.join("/")}`);
          const { segments, isDynamic } = parsePatternSegments(pattern);
          routes.push({
            pattern,
            kind: "page",
            segments,
            isDynamic,
            source: fullPath,
          });
        } else if (APP_ROUTE_FILES.has(lower)) {
          const pattern = normalizeRoutePath(`/${urlSegments.join("/")}`);
          const { segments, isDynamic } = parsePatternSegments(pattern);
          routes.push({
            pattern,
            kind: "api",
            segments,
            isDynamic,
            source: fullPath,
          });
        }
      }
    }
  }

  walk(appDir, []);
  return routes;
}
