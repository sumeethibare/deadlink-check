export { checkProject } from "./core/check-project.js";
export { ConfigError, loadConfig, validateConfig } from "./config/load-config.js";
export {
  DEFAULT_EXTENSIONS,
  DEFAULT_IGNORED_DIRS,
  type BrokenLink,
  type CheckOptions,
  type CheckResult,
  type DeadlinkConfig,
  type DiscoveredLink,
  type Framework,
  type LinkClassification,
  type ResolvedFramework,
  type RouteEntry,
  type RouteKind,
  type RouteRule,
  type RouteSegment,
  type SkippedLink,
} from "./config/types.js";
export { discoverFiles, compileGlobPattern } from "./scanner/discover-files.js";
export { classifyLink, parseLinks, parseLinksFromContent } from "./scanner/parse-links.js";
export {
  buildLineIndex,
  offsetToLocation,
  toPosixPath,
  type SourceLocation,
} from "./scanner/source-locations.js";
export {
  discoverNextAppRoutes,
  findNextAppDir,
} from "./routes/next-app-router.js";
export {
  discoverNextPagesRoutes,
  findNextPagesDir,
} from "./routes/next-pages-router.js";
export {
  discoverRoutesFromDir,
  discoverViteRoutes,
  extractRoutesFromRouterFile,
  readNextConfig,
  readViteConfig,
} from "./routes/vite-config.js";
export {
  buildRouteManifest,
  detectFramework,
  type RouteManifest,
} from "./routes/route-manifest.js";
export {
  joinRoutePaths,
  normalizeBasePath,
  normalizeRoutePath,
  parsePatternSegments,
  splitPathSegments,
  stripBasePath,
  stripQueryAndHash,
} from "./resolver/normalize-url.js";
export {
  findBestSuggestion,
  isPathIgnored,
  levenshteinDistance,
  matchPatternToPath,
  resolveLocalLink,
  type ResolutionResult,
  type ResolveContext,
} from "./resolver/resolve-local-link.js";
export {
  formatTerminalReport,
  shouldUseColor,
  type TerminalFormatOptions,
} from "./reporter/terminal.js";
export { formatJsonReport } from "./reporter/json.js";
