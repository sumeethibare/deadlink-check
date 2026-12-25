export type Framework = "auto" | "next" | "vite" | "static";

export type ResolvedFramework = Exclude<Framework, "auto">;

export type LinkClassification =
  | "internal-absolute"
  | "internal-relative"
  | "external"
  | "hash"
  | "protocol"
  | "dynamic";

export type RouteKind =
  | "page"
  | "api"
  | "asset"
  | "explicit"
  | "alias"
  | "redirect"
  | "rewrite";

export interface RouteSegment {
  type: "static" | "dynamic" | "catch-all" | "optional-catch-all";
  value: string;
}

export interface RouteEntry {
  pattern: string;
  kind: RouteKind;
  segments: RouteSegment[];
  isDynamic: boolean;
  source?: string;
  target?: string;
}

export interface DiscoveredLink {
  raw: string;
  file: string;
  line: number;
  column: number;
  kind: LinkClassification;
  tag?: string;
  attribute?: string;
  dynamic?: boolean;
}

export interface BrokenLink {
  file: string;
  line: number;
  column: number;
  raw: string;
  normalizedPath: string;
  kind: LinkClassification;
  reason: string;
  suggestion?: string;
  tag?: string;
  attribute?: string;
}

export interface SkippedLink {
  file: string;
  line: number;
  column: number;
  raw: string;
  kind: LinkClassification;
  reason: string;
}

export interface RouteRule {
  source: string;
  destination: string;
}

export interface DeadlinkConfig {
  framework?: Framework;
  basePath?: string;
  trailingSlash?: boolean | "ignore";
  ignore?: string[];
  ignorePaths?: string[];
  routes?: string[];
  routesDir?: string;
  routerFile?: string;
  publicDir?: string;
  linkComponents?: string[];
  aliases?: Record<string, string>;
  rewrites?: RouteRule[];
  redirects?: RouteRule[];
  includeExternal?: boolean;
  extensions?: string[];
  useGitignore?: boolean;
}

export interface CheckOptions extends DeadlinkConfig {
  cwd?: string;
  configPath?: string;
  verbose?: boolean;
}

export interface CheckResult {
  cwd: string;
  framework: ResolvedFramework;
  scannedFiles: number;
  totalLinks: number;
  checkedLinks: number;
  skippedLinks: number;
  routesCount: number;
  broken: BrokenLink[];
  skipped: SkippedLink[];
  routes: RouteEntry[];
  durationMs: number;
  warnings: string[];
  configPath?: string;
}

export const DEFAULT_EXTENSIONS = [
  ".jsx",
  ".tsx",
  ".js",
  ".ts",
  ".html",
  ".htm",
  ".md",
  ".mdx",
] as const;

export const DEFAULT_IGNORED_DIRS = [
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  ".nuxt",
  "out",
  "coverage",
] as const;
