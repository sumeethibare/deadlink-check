import fs from "node:fs";
import path from "node:path";
import { DEFAULT_EXTENSIONS, DEFAULT_IGNORED_DIRS } from "../config/types.js";
import { toPosixPath } from "./source-locations.js";

export interface DiscoverFilesOptions {
  cwd: string;
  extensions?: readonly string[];
  ignore?: readonly string[];
  useGitignore?: boolean;
}

interface IgnoreRule {
  regex: RegExp;
  dirOnly: boolean;
  anchored: boolean;
}

function escapeRegexChar(char: string): string {
  return char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
}

function globToRegexSource(glob: string): string {
  let result = "";
  let i = 0;
  while (i < glob.length) {
    const char = glob[i] ?? "";
    const next = glob[i + 1];
    if (char === "*" && next === "*") {
      const after = glob[i + 2];
      if (after === "/") {
        result += "(?:.*/)?";
        i += 3;
      } else {
        result += ".*";
        i += 2;
      }
    } else if (char === "*") {
      result += "[^/]*";
      i += 1;
    } else if (char === "?") {
      result += "[^/]";
      i += 1;
    } else {
      result += escapeRegexChar(char);
      i += 1;
    }
  }
  return result;
}

export function compileGlobPattern(rawPattern: string): IgnoreRule | null {
  let pattern = toPosixPath(rawPattern.trim());
  if (!pattern || pattern.startsWith("#")) return null;
  // Simple ignore parser skips negation rules for safety.
  if (pattern.startsWith("!")) return null;

  const dirOnly = pattern.endsWith("/");
  if (dirOnly) {
    pattern = pattern.slice(0, -1);
  }

  const anchored = pattern.startsWith("/");
  if (anchored) {
    pattern = pattern.slice(1);
  }

  if (!pattern) return null;

  const hasSlash = pattern.includes("/");
  const source = globToRegexSource(pattern);

  let fullSource: string;
  if (anchored || hasSlash) {
    fullSource = dirOnly ? `^${source}(?:/.*)?$` : `^${source}(?:/.*)?$`;
  } else {
    fullSource = `^(?:.*/)?${source}(?:/.*)?$`;
  }

  return {
    regex: new RegExp(fullSource),
    dirOnly,
    anchored: anchored || hasSlash,
  };
}

function loadGitignoreRules(cwd: string): IgnoreRule[] {
  const gitignorePath = path.join(cwd, ".gitignore");
  if (!fs.existsSync(gitignorePath)) return [];
  try {
    const content = fs.readFileSync(gitignorePath, "utf8");
    const rules: IgnoreRule[] = [];
    for (const line of content.split(/\r?\n/)) {
      const compiled = compileGlobPattern(line);
      if (compiled) rules.push(compiled);
    }
    return rules;
  } catch {
    return [];
  }
}

function matchesAnyRule(rules: readonly IgnoreRule[], relPosix: string, isDir: boolean): boolean {
  for (const rule of rules) {
    if (rule.dirOnly && !isDir) {
      // Still match files inside an ignored directory
      const parts = relPosix.split("/");
      let prefix = "";
      for (let i = 0; i < parts.length - 1; i += 1) {
        prefix = prefix ? `${prefix}/${parts[i]}` : (parts[i] ?? "");
        if (rule.regex.test(prefix)) return true;
      }
      continue;
    }
    if (rule.regex.test(relPosix)) return true;
  }
  return false;
}

export function discoverFiles(options: DiscoverFilesOptions): string[] {
  const cwd = path.resolve(options.cwd);
  const extSet = new Set(
    (options.extensions ?? DEFAULT_EXTENSIONS).map((ext) =>
      ext.startsWith(".") ? ext.toLowerCase() : `.${ext.toLowerCase()}`,
    ),
  );
  const ignoredDirSet = new Set<string>(DEFAULT_IGNORED_DIRS);
  const ignoreRules: IgnoreRule[] = [];

  if (options.useGitignore !== false) {
    ignoreRules.push(...loadGitignoreRules(cwd));
  }

  for (const pattern of options.ignore ?? []) {
    const compiled = compileGlobPattern(pattern);
    if (compiled) ignoreRules.push(compiled);
  }

  const results: string[] = [];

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
      const relPosix = toPosixPath(path.relative(cwd, fullPath));

      if (entry.isDirectory()) {
        if (entry.name.startsWith(".") || ignoredDirSet.has(entry.name)) {
          continue;
        }
        if (matchesAnyRule(ignoreRules, relPosix, true)) {
          continue;
        }
        walk(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!extSet.has(ext)) continue;
        if (matchesAnyRule(ignoreRules, relPosix, false)) {
          continue;
        }
        results.push(fullPath);
      }
    }
  }

  walk(cwd);
  results.sort((a, b) => toPosixPath(a).localeCompare(toPosixPath(b)));
  return results;
}
