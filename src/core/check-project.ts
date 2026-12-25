import fs from "node:fs";
import path from "node:path";
import { ConfigError, loadConfig } from "../config/load-config.js";
import type { BrokenLink, CheckOptions, CheckResult, SkippedLink } from "../config/types.js";
import { resolveLocalLink } from "../resolver/resolve-local-link.js";
import { buildRouteManifest } from "../routes/route-manifest.js";
import { discoverFiles } from "../scanner/discover-files.js";
import { parseLinks } from "../scanner/parse-links.js";

export async function checkProject(options: CheckOptions = {}): Promise<CheckResult> {
  const startedAt = Date.now();
  const cwd = path.resolve(options.cwd ?? process.cwd());

  if (!fs.existsSync(cwd)) {
    throw new ConfigError(`Target directory does not exist: ${cwd}`);
  }
  if (!fs.statSync(cwd).isDirectory()) {
    throw new ConfigError(`Target path is not a directory: ${cwd}`);
  }

  const { configPath, ...configOverrides } = options;
  // Strip non-config CheckOptions properties before validation.
  const { cwd: _cwd, verbose: _verbose, ...cleanOverrides } = configOverrides;
  void _cwd;
  void _verbose;

  const { config, configPath: resolvedConfigPath } = await loadConfig(
    cwd,
    configPath,
    cleanOverrides,
  );

  const manifest = buildRouteManifest(cwd, config);
  const files = discoverFiles({
    cwd,
    extensions: config.extensions,
    ignore: config.ignore,
    useGitignore: config.useGitignore,
  });

  const broken: BrokenLink[] = [];
  const skipped: SkippedLink[] = [];
  let totalLinks = 0;
  let checkedLinks = 0;

  for (const file of files) {
    const links = parseLinks(file, {
      linkComponents: config.linkComponents,
    });

    for (const link of links) {
      totalLinks += 1;

      if (link.kind === "dynamic") {
        skipped.push({
          file: link.file,
          line: link.line,
          column: link.column,
          raw: link.raw,
          kind: link.kind,
          reason: "Dynamic expression cannot be statically verified.",
        });
        continue;
      }

      if (link.kind === "external") {
        skipped.push({
          file: link.file,
          line: link.line,
          column: link.column,
          raw: link.raw,
          kind: link.kind,
          reason: "External URLs are out of scope for offline local checks.",
        });
        continue;
      }

      if (link.kind === "hash") {
        skipped.push({
          file: link.file,
          line: link.line,
          column: link.column,
          raw: link.raw,
          kind: link.kind,
          reason: "Hash-only anchor link.",
        });
        continue;
      }

      if (link.kind === "protocol") {
        skipped.push({
          file: link.file,
          line: link.line,
          column: link.column,
          raw: link.raw,
          kind: link.kind,
          reason: "Non-navigation protocol link.",
        });
        continue;
      }

      const resolution = resolveLocalLink(link, {
        cwd,
        routes: manifest.routes,
        basePath: manifest.basePath,
        trailingSlash: manifest.trailingSlash,
        ignorePaths: config.ignorePaths,
      });

      if (resolution.status === "ignored") {
        skipped.push({
          file: link.file,
          line: link.line,
          column: link.column,
          raw: link.raw,
          kind: link.kind,
          reason: `Matched ignorePaths rule for "${resolution.normalizedPath}".`,
        });
        continue;
      }

      checkedLinks += 1;

      if (resolution.status === "broken") {
        broken.push({
          file: link.file,
          line: link.line,
          column: link.column,
          raw: link.raw,
          normalizedPath: resolution.normalizedPath,
          kind: link.kind,
          reason: resolution.reason ?? `Broken local link "${resolution.normalizedPath}".`,
          suggestion: resolution.suggestion,
          tag: link.tag,
          attribute: link.attribute,
        });
      }
    }
  }

  return {
    cwd,
    framework: manifest.framework,
    scannedFiles: files.length,
    totalLinks,
    checkedLinks,
    skippedLinks: skipped.length,
    routesCount: manifest.routes.length,
    broken,
    skipped,
    routes: manifest.routes,
    durationMs: Date.now() - startedAt,
    warnings: manifest.warnings,
    configPath: resolvedConfigPath,
  };
}
