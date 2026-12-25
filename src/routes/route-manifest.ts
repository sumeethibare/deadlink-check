import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_IGNORED_DIRS,
  type DeadlinkConfig,
  type ResolvedFramework,
  type RouteEntry,
} from "../config/types.js";
import {
  normalizeBasePath,
  normalizeRoutePath,
  parsePatternSegments,
} from "../resolver/normalize-url.js";
import { toPosixPath } from "../scanner/source-locations.js";
import { discoverNextAppRoutes, findNextAppDir } from "./next-app-router.js";
import { discoverNextPagesRoutes, findNextPagesDir } from "./next-pages-router.js";
import {
  discoverRoutesFromDir,
  discoverViteRoutes,
  readNextConfig,
  readViteConfig,
} from "./vite-config.js";

export interface RouteManifest {
  framework: ResolvedFramework;
  routes: RouteEntry[];
  basePath: string;
  trailingSlash: boolean | "ignore";
  warnings: string[];
}

export function detectFramework(cwd: string, config: DeadlinkConfig): ResolvedFramework {
  if (config.framework && config.framework !== "auto") {
    return config.framework;
  }

  const nextConfig = readNextConfig(cwd);
  if (nextConfig.configPath || findNextAppDir(cwd) || findNextPagesDir(cwd)) {
    return "next";
  }

  const viteConfig = readViteConfig(cwd);
  if (viteConfig.configPath) {
    return "vite";
  }

  return "static";
}

function discoverPublicAssets(cwd: string, publicDirName: string): RouteEntry[] {
  const publicDir = path.resolve(cwd, publicDirName);
  if (!fs.existsSync(publicDir) || !fs.statSync(publicDir).isDirectory()) {
    return [];
  }

  const assets: RouteEntry[] = [];

  function walk(dir: string): void {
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
        if (entry.name.startsWith(".")) continue;
        walk(fullPath);
      } else if (entry.isFile()) {
        const rel = toPosixPath(path.relative(publicDir, fullPath));
        const pattern = normalizeRoutePath(`/${rel}`);
        const { segments, isDynamic } = parsePatternSegments(pattern);
        assets.push({
          pattern,
          kind: "asset",
          segments,
          isDynamic,
          source: fullPath,
        });
      }
    }
  }

  walk(publicDir);
  return assets;
}

function discoverStaticHtmlRoutes(cwd: string, publicDirName: string): RouteEntry[] {
  const routes: RouteEntry[] = [];
  const ignoredDirs = new Set<string>(DEFAULT_IGNORED_DIRS);
  const publicDir = path.resolve(cwd, publicDirName);

  function walk(dir: string): void {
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
        if (
          entry.name.startsWith(".") ||
          ignoredDirs.has(entry.name) ||
          path.resolve(fullPath) === publicDir
        ) {
          continue;
        }
        walk(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (ext !== ".html" && ext !== ".htm") continue;

        const rel = toPosixPath(path.relative(cwd, fullPath));
        const rawPattern = normalizeRoutePath(`/${rel}`);
        const { segments: rawSegs, isDynamic: rawDyn } = parsePatternSegments(rawPattern);
        routes.push({
          pattern: rawPattern,
          kind: "page",
          segments: rawSegs,
          isDynamic: rawDyn,
          source: fullPath,
        });

        // Clean URL alias without .html / index.html
        const withoutExt = rel.replace(/\.(html|htm)$/i, "");
        const cleanRel =
          withoutExt === "index"
            ? ""
            : withoutExt.endsWith("/index")
              ? withoutExt.slice(0, -"/index".length)
              : withoutExt;
        const cleanPattern = normalizeRoutePath(`/${cleanRel}`);
        if (cleanPattern !== rawPattern) {
          const { segments, isDynamic } = parsePatternSegments(cleanPattern);
          routes.push({
            pattern: cleanPattern,
            kind: "page",
            segments,
            isDynamic,
            source: fullPath,
          });
        }
      }
    }
  }

  walk(cwd);
  return routes;
}

function dedupeRoutes(routes: RouteEntry[]): RouteEntry[] {
  const seen = new Set<string>();
  const out: RouteEntry[] = [];
  for (const route of routes) {
    const key = `${route.kind}:${route.pattern}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(route);
  }
  return out;
}

export function buildRouteManifest(cwd: string, config: DeadlinkConfig): RouteManifest {
  const resolvedCwd = path.resolve(cwd);
  const framework = detectFramework(resolvedCwd, config);
  const warnings: string[] = [];
  const routes: RouteEntry[] = [];
  const publicDir = config.publicDir ?? "public";

  let detectedBasePath = "";
  let detectedTrailingSlash: boolean | "ignore" = "ignore";

  if (framework === "next") {
    const nextConfig = readNextConfig(resolvedCwd);
    detectedBasePath = nextConfig.basePath ?? "";
    if (nextConfig.trailingSlash !== undefined) {
      detectedTrailingSlash = nextConfig.trailingSlash;
    }

    const appRoutes = discoverNextAppRoutes(resolvedCwd);
    const pagesRoutes = discoverNextPagesRoutes(resolvedCwd);
    routes.push(...appRoutes, ...pagesRoutes);

    if (config.routesDir) {
      routes.push(...discoverRoutesFromDir(path.resolve(resolvedCwd, config.routesDir)));
    }
  } else if (framework === "vite") {
    const viteConfig = readViteConfig(resolvedCwd);
    detectedBasePath = viteConfig.basePath ?? "";
    routes.push(
      ...discoverViteRoutes(resolvedCwd, {
        routesDir: config.routesDir,
        routerFile: config.routerFile,
      }),
    );
    // Include index.html / static html if present in Vite root (when no explicit router routes exist)
    if (routes.length === 0) {
      routes.push(...discoverStaticHtmlRoutes(resolvedCwd, publicDir));
    }
  } else {
    routes.push(...discoverStaticHtmlRoutes(resolvedCwd, publicDir));
    if (config.routesDir) {
      routes.push(...discoverRoutesFromDir(path.resolve(resolvedCwd, config.routesDir)));
    }
  }

  // Static public assets.
  routes.push(...discoverPublicAssets(resolvedCwd, publicDir));

  // Explicit routes from config.
  for (const rawPattern of config.routes ?? []) {
    const pattern = normalizeRoutePath(rawPattern);
    const { segments, isDynamic } = parsePatternSegments(pattern);
    routes.push({
      pattern,
      kind: "explicit",
      segments,
      isDynamic,
      source: "config.routes",
    });
  }

  // Aliases from config.
  for (const [aliasPath, targetPath] of Object.entries(config.aliases ?? {})) {
    const pattern = normalizeRoutePath(aliasPath);
    const { segments, isDynamic } = parsePatternSegments(pattern);
    routes.push({
      pattern,
      kind: "alias",
      segments,
      isDynamic,
      source: "config.aliases",
      target: targetPath,
    });
  }

  // Redirects from config.
  for (const rule of config.redirects ?? []) {
    const pattern = normalizeRoutePath(rule.source);
    const { segments, isDynamic } = parsePatternSegments(pattern);
    routes.push({
      pattern,
      kind: "redirect",
      segments,
      isDynamic,
      source: "config.redirects",
      target: rule.destination,
    });
  }

  // Rewrites from config.
  for (const rule of config.rewrites ?? []) {
    const pattern = normalizeRoutePath(rule.source);
    const { segments, isDynamic } = parsePatternSegments(pattern);
    routes.push({
      pattern,
      kind: "rewrite",
      segments,
      isDynamic,
      source: "config.rewrites",
      target: rule.destination,
    });
  }

  const basePath = config.basePath ? normalizeBasePath(config.basePath) : detectedBasePath;
  const trailingSlash = config.trailingSlash ?? detectedTrailingSlash;

  const deduped = dedupeRoutes(routes);
  if (deduped.length === 0) {
    warnings.push(
      `No routes discovered for framework "${framework}" in "${toPosixPath(resolvedCwd)}". Configure "routes", "routesDir", or verify your project structure.`,
    );
  }

  return {
    framework,
    routes: deduped,
    basePath,
    trailingSlash,
    warnings,
  };
}
