import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  DEFAULT_EXTENSIONS,
  type DeadlinkConfig,
  type Framework,
  type RouteRule,
} from "./types.js";

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const VALID_FRAMEWORKS = new Set<Framework>(["auto", "next", "vite", "static"]);

const DEFAULT_CONFIG_CANDIDATES = [
  "deadlink.config.json",
  "deadlink.config.mjs",
  "deadlink.config.js",
  "deadlink.config.ts",
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertStringArray(value: unknown, field: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new ConfigError(`Config field "${field}" must be an array of strings.`);
  }
  return value;
}

function assertRouteRules(value: unknown, field: string): RouteRule[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new ConfigError(`Config field "${field}" must be an array of { source, destination } objects.`);
  }
  const rules: RouteRule[] = [];
  for (const item of value) {
    if (
      !isPlainObject(item) ||
      typeof item.source !== "string" ||
      typeof item.destination !== "string"
    ) {
      throw new ConfigError(
        `Config field "${field}" entries must have string "source" and "destination" properties.`,
      );
    }
    rules.push({ source: item.source, destination: item.destination });
  }
  return rules;
}

export function validateConfig(raw: unknown, sourceLabel = "config"): DeadlinkConfig {
  if (!isPlainObject(raw)) {
    throw new ConfigError(`Invalid ${sourceLabel}: expected a JSON/JS object.`);
  }

  if (raw.framework !== undefined) {
    if (typeof raw.framework !== "string" || !VALID_FRAMEWORKS.has(raw.framework as Framework)) {
      throw new ConfigError(
        `Invalid ${sourceLabel}: "framework" must be one of "auto", "next", "vite", "static".`,
      );
    }
  }

  if (raw.basePath !== undefined && typeof raw.basePath !== "string") {
    throw new ConfigError(`Invalid ${sourceLabel}: "basePath" must be a string.`);
  }

  if (
    raw.trailingSlash !== undefined &&
    typeof raw.trailingSlash !== "boolean" &&
    raw.trailingSlash !== "ignore"
  ) {
    throw new ConfigError(
      `Invalid ${sourceLabel}: "trailingSlash" must be a boolean or "ignore".`,
    );
  }

  if (raw.routesDir !== undefined && typeof raw.routesDir !== "string") {
    throw new ConfigError(`Invalid ${sourceLabel}: "routesDir" must be a string.`);
  }

  if (raw.routerFile !== undefined && typeof raw.routerFile !== "string") {
    throw new ConfigError(`Invalid ${sourceLabel}: "routerFile" must be a string.`);
  }

  if (raw.publicDir !== undefined && typeof raw.publicDir !== "string") {
    throw new ConfigError(`Invalid ${sourceLabel}: "publicDir" must be a string.`);
  }

  if (raw.includeExternal !== undefined && typeof raw.includeExternal !== "boolean") {
    throw new ConfigError(`Invalid ${sourceLabel}: "includeExternal" must be a boolean.`);
  }

  if (raw.useGitignore !== undefined && typeof raw.useGitignore !== "boolean") {
    throw new ConfigError(`Invalid ${sourceLabel}: "useGitignore" must be a boolean.`);
  }

  let aliases: Record<string, string> | undefined;
  if (raw.aliases !== undefined) {
    if (!isPlainObject(raw.aliases)) {
      throw new ConfigError(`Invalid ${sourceLabel}: "aliases" must be an object mapping paths to target paths.`);
    }
    aliases = {};
    for (const [key, val] of Object.entries(raw.aliases)) {
      if (typeof val !== "string") {
        throw new ConfigError(`Invalid ${sourceLabel}: alias "${key}" must map to a string.`);
      }
      aliases[key] = val;
    }
  }

  return {
    framework: raw.framework as Framework | undefined,
    basePath: raw.basePath as string | undefined,
    trailingSlash: raw.trailingSlash as boolean | "ignore" | undefined,
    ignore: assertStringArray(raw.ignore, "ignore"),
    ignorePaths: assertStringArray(raw.ignorePaths, "ignorePaths"),
    routes: assertStringArray(raw.routes, "routes"),
    routesDir: raw.routesDir as string | undefined,
    routerFile: raw.routerFile as string | undefined,
    publicDir: raw.publicDir as string | undefined,
    linkComponents: assertStringArray(raw.linkComponents, "linkComponents"),
    aliases,
    rewrites: assertRouteRules(raw.rewrites, "rewrites"),
    redirects: assertRouteRules(raw.redirects, "redirects"),
    includeExternal: raw.includeExternal as boolean | undefined,
    extensions: assertStringArray(raw.extensions, "extensions"),
    useGitignore: raw.useGitignore as boolean | undefined,
  };
}

export interface LoadedConfigResult {
  config: DeadlinkConfig;
  configPath?: string;
}

export async function loadConfig(
  cwd: string,
  explicitConfigPath?: string,
  overrides?: DeadlinkConfig,
): Promise<LoadedConfigResult> {
  let filePath: string | undefined;

  if (explicitConfigPath) {
    const resolved = path.resolve(cwd, explicitConfigPath);
    if (!fs.existsSync(resolved)) {
      throw new ConfigError(`Config file not found: ${resolved}`);
    }
    filePath = resolved;
  } else {
    for (const candidate of DEFAULT_CONFIG_CANDIDATES) {
      const resolved = path.join(cwd, candidate);
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        filePath = resolved;
        break;
      }
    }
  }

  let fileConfig: DeadlinkConfig = {};

  if (filePath) {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === ".json") {
      let parsed: unknown;
      try {
        const text = fs.readFileSync(filePath, "utf8");
        parsed = JSON.parse(text);
      } catch (err) {
        throw new ConfigError(
          `Failed to parse JSON config "${filePath}": ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      fileConfig = validateConfig(parsed, filePath);
    } else if (ext === ".js" || ext === ".mjs" || ext === ".ts" || ext === ".mts") {
      try {
        const mod = (await import(pathToFileURL(filePath).href)) as { default?: unknown };
        const raw = mod.default ?? mod;
        fileConfig = validateConfig(raw, filePath);
      } catch (err) {
        const hint =
          ext === ".ts" || ext === ".mts"
            ? " Ensure you are using Node.js with TypeScript support or switch to deadlink.config.json."
            : "";
        throw new ConfigError(
          `Failed to load config "${filePath}": ${err instanceof Error ? err.message : String(err)}.${hint}`,
        );
      }
    } else {
      throw new ConfigError(`Unsupported config file extension: "${ext}" (${filePath}).`);
    }
  }

  const validatedOverrides = overrides ? validateConfig(overrides, "options") : {};

  const merged: DeadlinkConfig = {
    framework: validatedOverrides.framework ?? fileConfig.framework ?? "auto",
    basePath: validatedOverrides.basePath ?? fileConfig.basePath ?? "",
    trailingSlash: validatedOverrides.trailingSlash ?? fileConfig.trailingSlash,
    ignore: [...(fileConfig.ignore ?? []), ...(validatedOverrides.ignore ?? [])],
    ignorePaths: [...(fileConfig.ignorePaths ?? []), ...(validatedOverrides.ignorePaths ?? [])],
    routes: validatedOverrides.routes ?? fileConfig.routes,
    routesDir: validatedOverrides.routesDir ?? fileConfig.routesDir,
    routerFile: validatedOverrides.routerFile ?? fileConfig.routerFile,
    publicDir: validatedOverrides.publicDir ?? fileConfig.publicDir ?? "public",
    linkComponents: [
      ...(fileConfig.linkComponents ?? []),
      ...(validatedOverrides.linkComponents ?? []),
    ],
    aliases: {
      ...(fileConfig.aliases ?? {}),
      ...(validatedOverrides.aliases ?? {}),
    },
    rewrites: [...(fileConfig.rewrites ?? []), ...(validatedOverrides.rewrites ?? [])],
    redirects: [...(fileConfig.redirects ?? []), ...(validatedOverrides.redirects ?? [])],
    includeExternal: validatedOverrides.includeExternal ?? fileConfig.includeExternal ?? false,
    extensions: validatedOverrides.extensions ?? fileConfig.extensions ?? [...DEFAULT_EXTENSIONS],
    useGitignore: validatedOverrides.useGitignore ?? fileConfig.useGitignore ?? true,
  };

  return { config: merged, configPath: filePath };
}
