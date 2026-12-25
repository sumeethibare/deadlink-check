# deadlink-check

**Catch likely broken internal links before deployment.**

[![npm version](https://img.shields.io/npm/v/deadlink-check)](https://www.npmjs.com/package/deadlink-check)
[![CI](https://github.com/sumeethibare/deadlink-check/actions/workflows/ci.yml/badge.svg)](https://github.com/sumeethibare/deadlink-check/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

An offline-first CLI and programmatic TypeScript library by **isuh & co** that statically verifies internal links across Next.js, Vite/React Router, static HTML, and Markdown/MDX projects using the TypeScript AST compiler API.

---

## Why This Package Exists

Broken internal links often slip into production when pages are renamed, moved, or mistyped. Traditional link crawlers require booting a dev server or deploying a preview build before they can check anything.

`deadlink-check` scans your source files and route structure directly — **zero network access and zero dev server required** — so you can catch likely dead internal links locally or in CI in milliseconds.

---

## Installation

Run directly without installing:

```bash
npx deadlink-check
```

Or install as a dev dependency:

```bash
npm install -D deadlink-check
```

Requires **Node.js >= 18.0.0**.

---

## Quick Start

```bash
# Auto-detect framework and scan the current directory
npx deadlink-check

# Scan a specific project directory
npx deadlink-check --cwd ./apps/web

# Force a framework mode
npx deadlink-check --framework next

# Machine-readable JSON output for CI or scripts
npx deadlink-check --json

# Show discovered routes and skipped links
npx deadlink-check --verbose
```

---

## API Reference & CLI Flags

### CLI Flags

All value flags accept both space-separated (`--cwd ./app`) and `=`-separated (`--cwd=./app`) forms.

| Flag | Description |
| --- | --- |
| `--cwd <path>` | Project directory to scan (default: current directory) |
| `--framework <auto\|next\|vite\|static>` | Framework mode (default: `auto`) |
| `--config <path>` | Path to config file (default: auto-detects `deadlink.config.json`, `.mjs`, `.js`, `.ts`) |
| `--json` | Output results as formatted JSON |
| `--no-color` | Disable colored terminal output |
| `--verbose` | Print discovered routes and skipped links |
| `-v, --version` | Show package version |
| `-h, --help` | Show help message |

### Exit Codes

| Code | Meaning |
| --- | --- |
| `0` | No likely broken internal links found |
| `1` | One or more likely broken internal links found |
| `2` | Invalid CLI arguments or configuration error |

### Configuration (`deadlink.config.json`)

Default auto-detected config filenames (in order): `deadlink.config.json`, `deadlink.config.mjs`, `deadlink.config.js`, `deadlink.config.ts`. Prefer `deadlink.config.json` in untrusted environments because JS/TS configs are dynamically imported as user code.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `framework` | `"auto" \| "next" \| "vite" \| "static"` | `"auto"` | Framework detection mode |
| `basePath` | `string` | `""` | URL prefix stripped before matching local routes (auto-read from `vite.config.*` / `next.config.*` when omitted) |
| `trailingSlash` | `boolean \| "ignore"` | `"ignore"` | Trailing slash handling (auto-read from `next.config.*` when omitted) |
| `ignore` | `string[]` | `[]` | File/directory glob patterns excluded from scanning |
| `ignorePaths` | `string[]` | `[]` | URL path prefixes or globs excluded from validation |
| `routes` | `string[]` | `undefined` | Explicit route patterns for custom or runtime-generated routes |
| `routesDir` | `string` | `undefined` | Directory containing file-based routes |
| `routerFile` | `string` | `undefined` | Source file to scan for static route definitions (`path: "..."` / `<Route path="..." />`) |
| `publicDir` | `string` | `"public"` | Directory containing static public assets |
| `linkComponents` | `string[]` | `[]` | Additional JSX component names inspected for `href` and `to` props (built-ins: `a` (`href`), `Link` (`href`/`to`), `NavLink` (`href`/`to`)) |
| `aliases` | `Record<string, string>` | `{}` | Map of accepted alias paths to destination paths |
| `rewrites` | `Array<{ source, destination }>` | `[]` | Rewrite rules whose `source` patterns are treated as valid |
| `redirects` | `Array<{ source, destination }>` | `[]` | Redirect rules whose `source` patterns are treated as valid |
| `extensions` | `string[]` | `[".jsx", ".tsx", ".js", ".ts", ".html", ".htm", ".md", ".mdx"]` | Override scanned file extensions |
| `useGitignore` | `boolean` | `true` | Respect `.gitignore` patterns during file discovery |

### Link Classification

| Kind | Example | Behavior |
| --- | --- | --- |
| `internal-absolute` | `/pricing`, `/dashboard/settings?tab=1#top` | Checked against discovered routes and `public/` assets |
| `internal-relative` | `./about.html`, `../docs` | Checked against local files and route directory |
| `external` | `https://example.com`, `//cdn.example.com` | Skipped (offline local check scope) |
| `hash` | `#section`, `""` | Skipped |
| `protocol` | `mailto:`, `tel:`, `javascript:`, `data:` | Skipped |
| `dynamic` | ``href={`/users/${id}`}``, `href={url}` | Skipped (never falsely reported as broken) |

### Programmatic API

Primary entry point:

```ts
checkProject(options?: CheckOptions): Promise<CheckResult>
```

`CheckOptions` extends `DeadlinkConfig` with:
- `cwd?: string` — Project directory to scan
- `configPath?: string` — Explicit config file path
- `verbose?: boolean` — Verbose flag (mirrors CLI behavior)

`CheckResult` returns:
`cwd`, `framework`, `scannedFiles`, `totalLinks`, `checkedLinks`, `skippedLinks`, `routesCount`, `broken`, `skipped`, `routes`, `durationMs`, `warnings`, `configPath?`.

Additional exports from `deadlink-check` (verified against `src/index.ts`):

- **Config**: `loadConfig`, `validateConfig`, `ConfigError`, `DEFAULT_EXTENSIONS`, `DEFAULT_IGNORED_DIRS`
- **Scanning**: `discoverFiles`, `compileGlobPattern`, `parseLinks`, `parseLinksFromContent`, `classifyLink`, `buildLineIndex`, `offsetToLocation`, `toPosixPath`
- **Routes**: `buildRouteManifest`, `detectFramework`, `discoverNextAppRoutes`, `findNextAppDir`, `discoverNextPagesRoutes`, `findNextPagesDir`, `discoverViteRoutes`, `discoverRoutesFromDir`, `extractRoutesFromRouterFile`, `readNextConfig`, `readViteConfig`
- **Resolution & normalization**: `normalizeRoutePath`, `normalizeBasePath`, `joinRoutePaths`, `parsePatternSegments`, `splitPathSegments`, `stripBasePath`, `stripQueryAndHash`, `resolveLocalLink`, `matchPatternToPath`, `isPathIgnored`, `findBestSuggestion`, `levenshteinDistance`
- **Reporters**: `formatTerminalReport`, `shouldUseColor`, `formatJsonReport`
- **Types**: `BrokenLink`, `CheckOptions`, `CheckResult`, `DeadlinkConfig`, `DiscoveredLink`, `Framework`, `LinkClassification`, `ResolutionResult`, `ResolveContext`, `ResolvedFramework`, `RouteEntry`, `RouteKind`, `RouteManifest`, `RouteRule`, `RouteSegment`, `SkippedLink`, `SourceLocation`, `TerminalFormatOptions`

---

## Practical Examples

### 1. Configuration File (`deadlink.config.json`)

```json
{
  "framework": "auto",
  "basePath": "",
  "trailingSlash": "ignore",
  "ignore": ["**/fixtures/**", "storybook-static/"],
  "ignorePaths": ["/legacy", "/api/*"],
  "routes": ["/custom-route"],
  "routesDir": "src/pages",
  "routerFile": "src/router.tsx",
  "publicDir": "public",
  "linkComponents": ["CustomLink", "RouterLink"],
  "aliases": {
    "/old-about": "/about"
  },
  "rewrites": [
    { "source": "/docs/:slug*", "destination": "/guides/:slug*" }
  ],
  "redirects": [
    { "source": "/blog-old", "destination": "/blog" }
  ],
  "useGitignore": true
}
```

### 2. Programmatic Usage

```ts
import { checkProject, formatTerminalReport } from "deadlink-check";

const result = await checkProject({
  cwd: "./apps/web",
  framework: "auto",
  linkComponents: ["AppLink"],
});

if (result.broken.length > 0) {
  console.error(formatTerminalReport(result, { color: false, verbose: true }));
  process.exitCode = 1;
}
```

### 3. GitHub Actions CI Check

```yaml
name: Check Internal Links

on: [push, pull_request]

jobs:
  deadlink-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npx deadlink-check --no-color
```

### 4. Save Machine-Readable JSON Report

```bash
npx deadlink-check --json > deadlink-report.json
```

---

## Framework Compatibility

| Target | Mode | What Is Discovered |
| --- | --- | --- |
| **Next.js App Router** | `next` / `auto` | `app/` & `src/app/`: `page.*`, `route.*`, route groups `(group)`, parallel slots `@slot`, dynamic `[id]`, catch-all `[...slug]`, optional catch-all `[[...slug]]`; reads `basePath` & `trailingSlash` from `next.config.*` |
| **Next.js Pages Router** | `next` / `auto` | `pages/` & `src/pages/`: `index`, nested directories, `api/` routes, dynamic segments; skips `_app`, `_document`, `_error` |
| **Vite / React Router** | `vite` / `auto` | Reads `base` from `vite.config.*`, parses static `path` entries in router files (including nested `children` / `<Route>`), supports `routesDir` and explicit `routerFile` / `routes` |
| **Static HTML** | `static` / `auto` | Discovers `.html` / `.htm` files and clean URL aliases (without `.html` or `index.html`); ignores HTML comments, `<script>`, and `<style>` |
| **Markdown / MDX** | All modes | Scans `.md` / `.mdx` links while ignoring fenced code blocks, inline code, and images |
| **Public Assets** | All modes | Treats files under `public/` (or custom `publicDir`) as valid static asset paths (e.g., `/favicon.ico`, `/images/logo.png`) |

Auto-detection order (`detectFramework`): `next` (presence of `next.config.*`, `app/`, or `pages/`) → `vite` (presence of `vite.config.*`) → `static`.

Typo suggestions for likely broken links use Levenshtein edit distance (e.g., `/dashboard/setting` → `Did you mean /dashboard/settings?`).

---

## Limitations

Static analysis cannot observe everything that happens at runtime:

- **Dynamic expressions** (e.g., ``href={`/posts/${post.slug}`}``, variables, function calls) are classified as `dynamic` and skipped rather than guessed.
- **Runtime redirects and middleware** (e.g., Next.js `middleware.ts`, server-side redirects, CDN/edge rules) are not executed. Declare them in `redirects`, `rewrites`, or `ignorePaths`.
- **External URLs** (`http://`, `https://`, protocol-relative `//`) are **skipped by default** to keep checks offline, fast, and deterministic. (Note: `includeExternal` is accepted in config validation for forward compatibility, but external fetching is not performed.)
- **Programmatic/computed route configs** built at runtime (helper factories, merged arrays, remote CMS routes) may require explicit `routes` entries in `deadlink.config.json`.
- **Hash fragment targets** (`#section-id`) are not verified against rendered DOM IDs.
- **JS/TS config files** (`deadlink.config.mjs`/`.js`/`.ts`/`.mts`) are executed when imported; use `deadlink.config.json` in untrusted repositories.

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md), our [Code of Conduct](CODE_OF_CONDUCT.md), and [SECURITY.md](SECURITY.md) before opening an issue or pull request on [sumeethibare/deadlink-check](https://github.com/sumeethibare/deadlink-check).

---

## License

[MIT](LICENSE) © 2026 **isuh & co**.

---

*Built by isuh & co — Small packages. Useful solutions.*
