import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import type { RouteEntry } from "../config/types.js";
import {
  joinRoutePaths,
  normalizeBasePath,
  normalizeRoutePath,
  parsePatternSegments,
} from "../resolver/normalize-url.js";

const VITE_CONFIG_CANDIDATES = [
  "vite.config.ts",
  "vite.config.mts",
  "vite.config.js",
  "vite.config.mjs",
  "vite.config.cjs",
];

const NEXT_CONFIG_CANDIDATES = [
  "next.config.ts",
  "next.config.mts",
  "next.config.js",
  "next.config.mjs",
  "next.config.cjs",
];

const ROUTER_FILE_CANDIDATES = [
  "src/router.tsx",
  "src/router.ts",
  "src/router.jsx",
  "src/router.js",
  "src/routes.tsx",
  "src/routes.ts",
  "src/routes.jsx",
  "src/routes.js",
  "src/App.tsx",
  "src/App.jsx",
  "src/App.ts",
  "src/App.js",
];

const ROUTE_FILE_EXTENSIONS = new Set([".js", ".jsx", ".ts", ".tsx", ".md", ".mdx"]);

export interface ViteConfigInfo {
  configPath?: string;
  basePath?: string;
}

export interface NextConfigInfo {
  configPath?: string;
  basePath?: string;
  trailingSlash?: boolean;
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
    default:
      return ts.ScriptKind.JS;
  }
}

function getStaticStringProperty(
  obj: ts.ObjectLiteralExpression,
  propName: string,
): string | undefined {
  for (const prop of obj.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const name = ts.isIdentifier(prop.name)
      ? prop.name.text
      : ts.isStringLiteral(prop.name)
        ? prop.name.text
        : undefined;
    if (name !== propName) continue;
    if (ts.isStringLiteral(prop.initializer) || ts.isNoSubstitutionTemplateLiteral(prop.initializer)) {
      return prop.initializer.text;
    }
  }
  return undefined;
}

function getStaticBooleanProperty(
  obj: ts.ObjectLiteralExpression,
  propName: string,
): boolean | undefined {
  for (const prop of obj.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const name = ts.isIdentifier(prop.name)
      ? prop.name.text
      : ts.isStringLiteral(prop.name)
        ? prop.name.text
        : undefined;
    if (name !== propName) continue;
    if (prop.initializer.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (prop.initializer.kind === ts.SyntaxKind.FalseKeyword) return false;
  }
  return undefined;
}

export function readViteConfig(cwd: string): ViteConfigInfo {
  for (const candidate of VITE_CONFIG_CANDIDATES) {
    const filePath = path.join(cwd, candidate);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) continue;

    let content: string;
    try {
      content = fs.readFileSync(filePath, "utf8");
    } catch {
      return { configPath: filePath };
    }

    const sourceFile = ts.createSourceFile(
      filePath,
      content,
      ts.ScriptTarget.Latest,
      true,
      getScriptKind(filePath),
    );

    let basePath: string | undefined;

    function visit(node: ts.Node): void {
      if (basePath !== undefined) return;
      if (ts.isObjectLiteralExpression(node)) {
        const rawBase = getStaticStringProperty(node, "base");
        if (rawBase !== undefined) {
          // Ignore relative "./" base for URL prefix stripping.
          if (rawBase !== "./" && rawBase !== ".") {
            basePath = normalizeBasePath(rawBase);
          }
          return;
        }
      }
      ts.forEachChild(node, visit);
    }

    visit(sourceFile);
    return { configPath: filePath, basePath };
  }
  return {};
}

export function readNextConfig(cwd: string): NextConfigInfo {
  for (const candidate of NEXT_CONFIG_CANDIDATES) {
    const filePath = path.join(cwd, candidate);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) continue;

    let content: string;
    try {
      content = fs.readFileSync(filePath, "utf8");
    } catch {
      return { configPath: filePath };
    }

    const sourceFile = ts.createSourceFile(
      filePath,
      content,
      ts.ScriptTarget.Latest,
      true,
      getScriptKind(filePath),
    );

    let basePath: string | undefined;
    let trailingSlash: boolean | undefined;

    function visit(node: ts.Node): void {
      if (ts.isObjectLiteralExpression(node)) {
        if (basePath === undefined) {
          const rawBase = getStaticStringProperty(node, "basePath");
          if (rawBase !== undefined) {
            basePath = normalizeBasePath(rawBase);
          }
        }
        if (trailingSlash === undefined) {
          const rawSlash = getStaticBooleanProperty(node, "trailingSlash");
          if (rawSlash !== undefined) {
            trailingSlash = rawSlash;
          }
        }
      }
      ts.forEachChild(node, visit);
    }

    visit(sourceFile);
    return { configPath: filePath, basePath, trailingSlash };
  }
  return {};
}

function getJsxRoutePath(attrs: ts.JsxAttributes): string | undefined {
  for (const prop of attrs.properties) {
    if (!ts.isJsxAttribute(prop)) continue;
    if (prop.name.getText() !== "path") continue;
    const init = prop.initializer;
    if (!init) continue;
    if (ts.isStringLiteral(init)) return init.text;
    if (
      ts.isJsxExpression(init) &&
      init.expression &&
      (ts.isStringLiteral(init.expression) ||
        ts.isNoSubstitutionTemplateLiteral(init.expression))
    ) {
      return init.expression.text;
    }
  }
  return undefined;
}

function hasJsxIndexAttr(attrs: ts.JsxAttributes): boolean {
  for (const prop of attrs.properties) {
    if (!ts.isJsxAttribute(prop)) continue;
    if (prop.name.getText() === "index") return true;
  }
  return false;
}

function isBareWildcard(rawPath: string): boolean {
  const trimmed = rawPath.trim();
  return trimmed === "*" || trimmed === "/*";
}

export function extractRoutesFromRouterFile(filePath: string): RouteEntry[] {
  let content: string;
  try {
    content = fs.readFileSync(filePath, "utf8");
  } catch {
    return [];
  }

  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
    getScriptKind(filePath),
  );

  const routes: RouteEntry[] = [];
  const seen = new Set<string>();

  function addRoute(pattern: string): void {
    const normalized = normalizeRoutePath(pattern);
    if (seen.has(normalized)) return;
    seen.add(normalized);
    const { segments, isDynamic } = parsePatternSegments(normalized);
    routes.push({
      pattern: normalized,
      kind: "page",
      segments,
      isDynamic,
      source: filePath,
    });
  }

  function visitObjectRoute(obj: ts.ObjectLiteralExpression, parentPath: string): boolean {
    const routePath = getStaticStringProperty(obj, "path");
    const isIndex = getStaticBooleanProperty(obj, "index") === true;

    let currentPath = parentPath;
    let foundRoute = false;

    if (routePath !== undefined) {
      if (isBareWildcard(routePath)) {
        // Do not register bare catch-all not-found routes as valid destinations.
        return true;
      }
      currentPath = joinRoutePaths(parentPath, routePath);
      addRoute(currentPath);
      foundRoute = true;
    } else if (isIndex) {
      addRoute(parentPath || "/");
      foundRoute = true;
    }

    for (const prop of obj.properties) {
      if (!ts.isPropertyAssignment(prop)) continue;
      const name = ts.isIdentifier(prop.name)
        ? prop.name.text
        : ts.isStringLiteral(prop.name)
          ? prop.name.text
          : undefined;
      if (name === "children" && ts.isArrayLiteralExpression(prop.initializer)) {
        for (const elem of prop.initializer.elements) {
          if (ts.isObjectLiteralExpression(elem)) {
            visitObjectRoute(elem, currentPath);
          }
        }
      }
    }

    return foundRoute;
  }

  function visit(node: ts.Node, jsxParentPath: string): void {
    if (ts.isJsxElement(node)) {
      const tagName = node.openingElement.tagName.getText(sourceFile);
      if (tagName === "Route" || tagName.endsWith(".Route")) {
        const routePath = getJsxRoutePath(node.openingElement.attributes);
        const isIndex = hasJsxIndexAttr(node.openingElement.attributes);
        let nextParent = jsxParentPath;
        if (routePath !== undefined) {
          if (!isBareWildcard(routePath)) {
            nextParent = joinRoutePaths(jsxParentPath, routePath);
            addRoute(nextParent);
          } else {
            return;
          }
        } else if (isIndex) {
          addRoute(jsxParentPath || "/");
        }
        for (const child of node.children) {
          visit(child, nextParent);
        }
        return;
      }
    }

    if (ts.isJsxSelfClosingElement(node)) {
      const tagName = node.tagName.getText(sourceFile);
      if (tagName === "Route" || tagName.endsWith(".Route")) {
        const routePath = getJsxRoutePath(node.attributes);
        const isIndex = hasJsxIndexAttr(node.attributes);
        if (routePath !== undefined && !isBareWildcard(routePath)) {
          addRoute(joinRoutePaths(jsxParentPath, routePath));
        } else if (isIndex) {
          addRoute(jsxParentPath || "/");
        }
        return;
      }
    }

    if (ts.isObjectLiteralExpression(node)) {
      if (visitObjectRoute(node, "")) {
        return;
      }
    }

    ts.forEachChild(node, (child) => visit(child, jsxParentPath));
  }

  visit(sourceFile, "");
  return routes;
}

export function discoverRoutesFromDir(routesDir: string): RouteEntry[] {
  if (!fs.existsSync(routesDir) || !fs.statSync(routesDir).isDirectory()) {
    return [];
  }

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
        if (entry.name.startsWith("_") || entry.name.startsWith(".")) continue;
        walk(fullPath, [...urlSegments, entry.name]);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!ROUTE_FILE_EXTENSIONS.has(ext)) continue;
        const baseName = path.basename(entry.name, path.extname(entry.name));
        if (baseName.startsWith("_") || entry.name.endsWith(".d.ts")) continue;

        const segs =
          baseName.toLowerCase() === "index"
            ? urlSegments
            : [...urlSegments, baseName];
        const pattern = normalizeRoutePath(`/${segs.join("/")}`);
        const { segments, isDynamic } = parsePatternSegments(pattern);
        routes.push({
          pattern,
          kind: "page",
          segments,
          isDynamic,
          source: fullPath,
        });
      }
    }
  }

  walk(routesDir, []);
  return routes;
}

export interface DiscoverViteRoutesOptions {
  routesDir?: string;
  routerFile?: string;
}

export function discoverViteRoutes(
  cwd: string,
  options: DiscoverViteRoutesOptions = {},
): RouteEntry[] {
  const routes: RouteEntry[] = [];

  if (options.routesDir) {
    routes.push(...discoverRoutesFromDir(path.resolve(cwd, options.routesDir)));
  }

  if (options.routerFile) {
    const resolved = path.resolve(cwd, options.routerFile);
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      routes.push(...extractRoutesFromRouterFile(resolved));
    }
  } else {
    for (const candidate of ROUTER_FILE_CANDIDATES) {
      const resolved = path.join(cwd, candidate);
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        routes.push(...extractRoutesFromRouterFile(resolved));
      }
    }
  }

  return routes;
}
