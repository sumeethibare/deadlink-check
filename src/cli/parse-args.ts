import type { Framework } from "../config/types.js";

export interface ParsedCliArgs {
  help: boolean;
  version: boolean;
  cwd?: string;
  framework?: Framework;
  configPath?: string;
  json: boolean;
  noColor: boolean;
  verbose: boolean;
}

export class CliArgError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CliArgError";
  }
}

const VALID_FRAMEWORKS = new Set<Framework>(["auto", "next", "vite", "static"]);

export function getHelpText(): string {
  return `deadlink-check - Catch likely broken internal links before deployment.

Usage:
  deadlink-check [options]

Options:
  --cwd <path>                         Project directory to scan (default: current directory)
  --framework <auto|next|vite|static>  Framework mode (default: auto)
  --config <path>                      Path to config file (default: deadlink.config.json)
  --json                               Output results as JSON
  --no-color                           Disable colored terminal output
  --verbose                            Print discovered routes and skipped links
  -v, --version                        Show version number
  -h, --help                           Show this help message

Exit codes:
  0  No likely broken internal links found
  1  One or more likely broken internal links found
  2  Invalid CLI arguments or configuration error
`;
}

function takeValue(argv: readonly string[], index: number, flagName: string): string {
  const value = argv[index];
  if (value === undefined || value.startsWith("-")) {
    throw new CliArgError(`Option "${flagName}" requires a value.`);
  }
  return value;
}

export function parseArgs(argv: readonly string[]): ParsedCliArgs {
  const parsed: ParsedCliArgs = {
    help: false,
    version: false,
    json: false,
    noColor: false,
    verbose: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";

    if (arg === "-h" || arg === "--help") {
      parsed.help = true;
      continue;
    }

    if (arg === "-v" || arg === "--version") {
      parsed.version = true;
      continue;
    }

    if (arg === "--json") {
      parsed.json = true;
      continue;
    }

    if (arg === "--no-color") {
      parsed.noColor = true;
      continue;
    }

    if (arg === "--verbose") {
      parsed.verbose = true;
      continue;
    }

    if (arg === "--cwd") {
      i += 1;
      parsed.cwd = takeValue(argv, i, "--cwd");
      continue;
    }

    if (arg.startsWith("--cwd=")) {
      const value = arg.slice("--cwd=".length);
      if (!value) throw new CliArgError(`Option "--cwd" requires a value.`);
      parsed.cwd = value;
      continue;
    }

    if (arg === "--framework") {
      i += 1;
      const value = takeValue(argv, i, "--framework");
      if (!VALID_FRAMEWORKS.has(value as Framework)) {
        throw new CliArgError(
          `Invalid --framework value "${value}". Expected one of: auto, next, vite, static.`,
        );
      }
      parsed.framework = value as Framework;
      continue;
    }

    if (arg.startsWith("--framework=")) {
      const value = arg.slice("--framework=".length);
      if (!VALID_FRAMEWORKS.has(value as Framework)) {
        throw new CliArgError(
          `Invalid --framework value "${value}". Expected one of: auto, next, vite, static.`,
        );
      }
      parsed.framework = value as Framework;
      continue;
    }

    if (arg === "--config") {
      i += 1;
      parsed.configPath = takeValue(argv, i, "--config");
      continue;
    }

    if (arg.startsWith("--config=")) {
      const value = arg.slice("--config=".length);
      if (!value) throw new CliArgError(`Option "--config" requires a value.`);
      parsed.configPath = value;
      continue;
    }

    throw new CliArgError(`Unknown option "${arg}". Run with --help for usage information.`);
  }

  return parsed;
}
