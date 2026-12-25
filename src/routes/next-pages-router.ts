import fs from "node:fs";
import path from "node:path";
import type { RouteEntry } from "../config/types.js";
import { normalizeRoutePath, parsePatternSegments } from "../resolver/normalize-url.js";

const PAGES_EXTENSIONS = new Set([".js", ".jsx", ".ts", ".tsx", ".md", ".mdx"]);

export function findNextPagesDir(cwd: string): string | null {
  const candidates = [path.join(cwd, "src", "pages"), path.join(cwd, "pages")];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      return candidate;
    }
  }
  return null;
}

export function discoverNextPagesRoutes(cwd: string): RouteEntry[] {
  const pagesDir = findNextPagesDir(cwd);
  if (!pagesDir) return [];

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
        // Skip private directories starting with _.
        if (entry.name.startsWith("_")) continue;
        walk(fullPath, [...urlSegments, entry.name]);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!PAGES_EXTENSIONS.has(ext)) continue;

        const baseName = path.basename(entry.name, path.extname(entry.name));
        // Skip _app, _document, _error, _middleware, etc.
        if (baseName.startsWith("_")) continue;
        // Skip TypeScript declaration files.
        if (entry.name.endsWith(".d.ts")) continue;

        const routeSegs =
          baseName.toLowerCase() === "index"
            ? urlSegments
            : [...urlSegments, baseName];

        const pattern = normalizeRoutePath(`/${routeSegs.join("/")}`);
        const { segments, isDynamic } = parsePatternSegments(pattern);
        const isApi = routeSegs[0] === "api";

        routes.push({
          pattern,
          kind: isApi ? "api" : "page",
          segments,
          isDynamic,
          source: fullPath,
        });
      }
    }
  }

  walk(pagesDir, []);
  return routes;
}
