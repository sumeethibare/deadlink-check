import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ConfigError } from "../config/load-config.js";
import { checkProject } from "../core/check-project.js";
import { formatJsonReport } from "../reporter/json.js";
import { formatTerminalReport, shouldUseColor } from "../reporter/terminal.js";
import { CliArgError, getHelpText, parseArgs } from "./parse-args.js";

function readPackageVersion(): string {
  try {
    const thisDir = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
      path.resolve(thisDir, "../../package.json"),
      path.resolve(thisDir, "../package.json"),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        const pkg = JSON.parse(fs.readFileSync(candidate, "utf8")) as { version?: string };
        if (typeof pkg.version === "string") return pkg.version;
      }
    }
  } catch {
    // Fallback below
  }
  return "1.0.0";
}

export async function runCli(argv: readonly string[]): Promise<number> {
  let args;
  try {
    args = parseArgs(argv);
  } catch (err) {
    const message = err instanceof CliArgError ? err.message : String(err);
    console.error(`Error: ${message}`);
    return 2;
  }

  if (args.help) {
    console.log(getHelpText());
    return 0;
  }

  if (args.version) {
    console.log(readPackageVersion());
    return 0;
  }

  try {
    const result = await checkProject({
      cwd: args.cwd,
      framework: args.framework,
      configPath: args.configPath,
      verbose: args.verbose,
    });

    if (args.json) {
      console.log(formatJsonReport(result));
    } else {
      console.log(
        formatTerminalReport(result, {
          color: shouldUseColor(args.noColor),
          verbose: args.verbose,
        }),
      );
    }

    return result.broken.length > 0 ? 1 : 0;
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`Config error: ${err.message}`);
      return 2;
    }
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
}

runCli(process.argv.slice(2)).then((exitCode) => {
  process.exitCode = exitCode;
});
