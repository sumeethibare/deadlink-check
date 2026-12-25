# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-25

### Added

- Initial release of `deadlink-check`.
- TypeScript AST-based JSX/TSX/JS/TS link scanner (`a`, `Link`, `NavLink`, custom `linkComponents`).
- HTML and Markdown/MDX link scanning that ignores comments, scripts, styles, fenced code blocks, inline code, and images.
- Route discovery for Next.js App Router, Next.js Pages Router, Vite configs/routers, static HTML, and `public/` assets.
- Support for dynamic (`[id]`, `:id`), catch-all (`[...slug]`), optional catch-all (`[[...slug]]`), route groups `(group)`, and parallel routes `@slot`.
- URL normalization for Windows/POSIX paths, query strings, hashes, `basePath`, and `trailingSlash`.
- False-positive controls via `aliases`, `rewrites`, `redirects`, and `ignorePaths`.
- Levenshtein typo suggestions for likely broken links.
- CLI (`deadlink-check`) with `--cwd`, `--framework`, `--config`, `--json`, `--no-color`, `--verbose`, `--version`, and `--help`.
- Programmatic API and Vitest test suite.
