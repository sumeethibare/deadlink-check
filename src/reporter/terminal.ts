import path from "node:path";
import type { CheckResult } from "../config/types.js";
import { toPosixPath } from "../scanner/source-locations.js";

export interface TerminalFormatOptions {
  color?: boolean;
  verbose?: boolean;
}

interface Palette {
  red: (s: string) => string;
  green: (s: string) => string;
  yellow: (s: string) => string;
  cyan: (s: string) => string;
  dim: (s: string) => string;
  bold: (s: string) => string;
}

function createPalette(useColor: boolean): Palette {
  if (!useColor) {
    const id = (s: string) => s;
    return {
      red: id,
      green: id,
      yellow: id,
      cyan: id,
      dim: id,
      bold: id,
    };
  }
  const wrap = (code: string) => (s: string) => `\u001b[${code}m${s}\u001b[0m`;
  return {
    red: wrap("31"),
    green: wrap("32"),
    yellow: wrap("33"),
    cyan: wrap("36"),
    dim: wrap("2"),
    bold: wrap("1"),
  };
}

export function shouldUseColor(noColorFlag: boolean): boolean {
  if (noColorFlag) return false;
  if (process.env.NO_COLOR !== undefined) return false;
  if (process.env.FORCE_COLOR !== undefined && process.env.FORCE_COLOR !== "0") return true;
  return Boolean(process.stdout.isTTY);
}

export function formatTerminalReport(
  result: CheckResult,
  options: TerminalFormatOptions = {},
): string {
  const c = createPalette(options.color ?? false);
  const lines: string[] = [];

  lines.push(
    `${c.bold("deadlink-check")} ${c.dim(`(${result.framework} · ${result.scannedFiles} files · ${result.routesCount} routes · ${result.durationMs}ms)`)}`,
  );

  for (const warning of result.warnings) {
    lines.push(`${c.yellow("warning:")} ${warning}`);
  }

  if (options.verbose) {
    lines.push("");
    lines.push(c.bold(`Discovered routes (${result.routes.length}):`));
    for (const route of result.routes) {
      lines.push(`  ${c.dim(route.kind.padEnd(8))} ${route.pattern}`);
    }

    if (result.skipped.length > 0) {
      lines.push("");
      lines.push(c.bold(`Skipped links (${result.skipped.length}):`));
      for (const item of result.skipped) {
        const rel = toPosixPath(path.relative(result.cwd, item.file));
        lines.push(
          `  ${c.dim(`${rel}:${item.line}:${item.column}`)} ${item.raw} ${c.dim(`[${item.kind}]`)}`,
        );
      }
    }
  }

  lines.push("");

  if (result.broken.length === 0) {
    lines.push(
      `${c.green("OK")} No likely broken internal links found (${result.checkedLinks} checked, ${result.skippedLinks} skipped).`,
    );
    return lines.join("\n");
  }

  lines.push(
    `${c.red("Found")} ${c.bold(String(result.broken.length))} likely broken internal ${result.broken.length === 1 ? "link" : "links"}:`,
  );
  lines.push("");

  for (const item of result.broken) {
    const rel = toPosixPath(path.relative(result.cwd, item.file));
    const location = `${rel}:${item.line}:${item.column}`;
    lines.push(`  ${c.cyan(location)}  ${c.red(item.raw)}`);
    lines.push(`    ${c.dim(item.reason)}`);
    if (item.suggestion) {
      lines.push(`    ${c.yellow(`Did you mean ${item.suggestion}?`)}`);
    }
  }

  lines.push("");
  lines.push(
    c.dim(
      `Summary: ${result.broken.length} broken, ${result.checkedLinks} checked, ${result.skippedLinks} skipped.`,
    ),
  );

  return lines.join("\n");
}
