# Release Checklist — `deadlink-check`

Maintainer: **isuh & co** (*Small packages. Useful solutions.*)  
Repository: <https://github.com/sumeethibare/deadlink-check>  
npm package: `deadlink-check` (unscoped; verified `404` on `registry.npmjs.org` as of 2026-12-25)

---

## 0. Version Decision: `1.0.0` vs `1.0.0-beta.0`

The repository is currently at **`1.0.0`** (not bumped in Phase 3). Decide before publishing the very first tarball to npm:

- **Option A — Publish `1.0.0-beta.0` first (recommended for initial field validation)**:
  - Set `"version": "1.0.0-beta.0"` in `package.json`, update `CHANGELOG.md`, and publish under the `beta` dist-tag (`npm publish --tag beta`).
  - Gather real-world feedback on Next.js/Vite/static edge cases before claiming stable `1.0.0` under the `latest` tag.
  - Promote to `1.0.0` (`latest`) once verified.
- **Option B — Publish `1.0.0` directly**:
  - Keep `"version": "1.0.0"` only if you are ready to commit to SemVer stability for the public CLI flags, config schema, and exported TypeScript API.

> Do **not** publish a `1.0.0` prerelease or final release until you have intentionally chosen Option A or Option B.

---

## 1. Pre-Release Validation

- [ ] Confirm you are on a clean `main` branch with up-to-date remote commits.
- [ ] Confirm npm package name `deadlink-check` is still unclaimed / owned by your npm account (`npm view deadlink-check`).
- [ ] Verify `package.json` metadata:
  - `name`: `"deadlink-check"`
  - `version`: matches the chosen release version (`1.0.0-beta.0` or `1.0.0`)
  - `author`: `"isuh & co"`
  - `license`: `"MIT"`
  - `repository.url`: `"git+https://github.com/sumeethibare/deadlink-check.git"`
  - `homepage`: `"https://github.com/sumeethibare/deadlink-check#readme"`
  - `bugs.url`: `"https://github.com/sumeethibare/deadlink-check/issues"`
  - `engines.node`: `">=18.0.0"`
  - `files`: `["dist", "README.md", "LICENSE"]`
- [ ] Confirm `LICENSE`, `README.md`, `CHANGELOG.md`, `SECURITY.md`, and `CONTRIBUTING.md` match the release version and contain no placeholder emails or wrong repository links.
- [ ] Run full local checks:
  ```bash
  npm ci
  npm run typecheck
  npm run build
  npm test
  npm pack --dry-run
  ```
- [ ] Confirm the `npm pack --dry-run` file list contains **only**:
  - `dist/`
  - `README.md`
  - `LICENSE`
  - `package.json`
- [ ] Confirm GitHub Actions CI (`.github/workflows/ci.yml`) is green on Node `22`, `24`, and `26` across Linux, macOS, and Windows.

---

## 2. Publish to npm

> Only run these commands when you are authenticated (`npm whoami`) and ready to publish.

### Beta Release (Option A — recommended first publish)

```bash
# Ensure version is e.g. 1.0.0-beta.0
npm publish --tag beta --access public
```

### Stable Release (Option B / promotion after beta)

```bash
# Ensure version is e.g. 1.0.0
npm publish --access public
```

*(Note: `prepublishOnly` automatically runs `npm run typecheck && npm run build && npm test` before upload.)*

---

## 3. Git Tag & GitHub Release (`sumeethibare/deadlink-check`)

- [ ] Create and push an annotated tag matching the published version (e.g., `v1.0.0-beta.0` or `v1.0.0`):
  ```bash
  git tag -a v<VERSION> -m "Release v<VERSION>"
  git push origin v<VERSION>
  ```
- [ ] Open <https://github.com/sumeethibare/deadlink-check/releases/new>.
- [ ] Select tag `v<VERSION>`.
- [ ] Draft release notes using [`.github/RELEASE_NOTES_TEMPLATE.md`](.github/RELEASE_NOTES_TEMPLATE.md) and `CHANGELOG.md`.
- [ ] Mark as **pre-release** if publishing a `-beta.*` version.
- [ ] Publish the GitHub Release.

---

## 4. Post-Release Smoke Checks

- [ ] Verify the package page renders cleanly on npm: <https://www.npmjs.com/package/deadlink-check>
- [ ] Verify dist-tags:
  ```bash
  npm dist-tag ls deadlink-check
  ```
- [ ] Smoke-test CLI execution in a clean temporary directory (outside this repo):
  ```bash
  npx --yes deadlink-check@<VERSION> --version
  npx --yes deadlink-check@<VERSION> --help
  ```
- [ ] Smoke-test installing in a sample Next.js, Vite, or static HTML fixture and running `npx deadlink-check`.
- [ ] Verify README badges (npm version, CI status, MIT license) resolve correctly on both GitHub and npmjs.com.

---

## 5. Rollback & Deprecation

npm strongly restricts unpublishing packages after 72 hours (and packages with dependents). Prefer deprecation + a patch release.

### If a published version has a critical bug:

1. **Move the `latest` dist-tag** back to the last known good version (if one exists):
   ```bash
   npm dist-tag add deadlink-check@<LAST_GOOD_VERSION> latest
   ```
2. **Deprecate the broken version** with a clear reason and replacement:
   ```bash
   npm deprecate deadlink-check@<BAD_VERSION> "Critical issue in <BAD_VERSION>. Upgrade to <FIXED_VERSION>."
   ```
3. **Fix forward**: ship a patch release (e.g., `1.0.1` or `1.0.0-beta.1`), update `CHANGELOG.md`, re-run this checklist, and publish.
4. **Update the GitHub Release** notes to warn users and link to the fixed release.
5. **Unpublish only as a last resort** (within 72 hours, strictly for accidental/broken first publish):
   ```bash
   npm unpublish deadlink-check@<BAD_VERSION>
   ```
