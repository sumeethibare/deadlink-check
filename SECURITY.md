# Security Policy

Maintained by **isuh & co** for [`deadlink-check`](https://github.com/sumeethibare/deadlink-check).

## Reporting a Vulnerability

If you discover a security vulnerability in `deadlink-check`, please do **not** open a public issue or pull request.

Instead, report it privately via GitHub Security Advisories:

https://github.com/sumeethibare/deadlink-check/security/advisories/new

Please include:

- A description of the vulnerability and its potential impact.
- Minimal reproduction steps or a proof-of-concept fixture.
- The version of `deadlink-check`, Node.js, and operating system affected.
- Any suggested fix or mitigation, if available.

## Response Expectations

Maintainers will acknowledge reports as soon as reasonably possible, assess impact and scope, and coordinate remediation and disclosure through the private advisory thread.

## Scope Notes

- `deadlink-check` does not execute scanned source code files (`vite.config.*`, `next.config.*`, or application source files are parsed with the TypeScript AST compiler API only).
- JavaScript/TypeScript configuration files (`deadlink.config.mjs`/`.js`/`.ts`/`.mts`) are explicitly imported as user code when present; prefer `deadlink.config.json` in untrusted environments.
- Path traversal or unsafe file reads outside the configured project root during scanning/resolution are considered security-relevant.
