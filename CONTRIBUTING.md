# Contributing to deadlink-check

Thank you for contributing to `deadlink-check` (maintained by **isuh & co** — *Small packages. Useful solutions.*).

Repository: <https://github.com/sumeethibare/deadlink-check>

## Development Environment

- **Runtime compatibility (`engines.node`)**: Node.js `>= 18.0.0`
- **CI / development tooling**: Node.js `22`, `24`, and `26` (tested on Linux, macOS, and Windows in `.github/workflows/ci.yml`)
- **Package manager**: `npm`

## Development Setup

```bash
git clone https://github.com/sumeethibare/deadlink-check.git
cd deadlink-check
npm ci
npm run typecheck
npm run build
npm test
```

## Guidelines

- Keep the core scanner offline-first and deterministic.
- Prefer TypeScript AST inspection over regular expressions for JS/TS/JSX/TSX source files.
- Add or update Vitest tests in `tests/` for any bug fix or feature.
- Avoid introducing unnecessary runtime dependencies.
- Keep false positives low: skip dynamic expressions rather than guessing runtime values.
- Ensure paths work consistently on Linux, macOS, and Windows (normalize with POSIX `/` where appropriate).

## Pull Request Workflow

1. Fork [`sumeethibare/deadlink-check`](https://github.com/sumeethibare/deadlink-check) and create a focused branch.
2. Make your changes with targeted tests and documentation updates when behavior changes.
3. Verify locally before pushing:
   ```bash
   npm run typecheck
   npm run build
   npm test
   npm pack --dry-run
   ```
4. Open a pull request using the repository PR template explaining what changed and why.
5. For security issues, do **not** open a public issue or PR — follow [SECURITY.md](SECURITY.md).
