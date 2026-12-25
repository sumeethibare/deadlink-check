import type { CheckResult } from "../config/types.js";
import { toPosixPath } from "../scanner/source-locations.js";

export function formatJsonReport(result: CheckResult): string {
  const normalized: CheckResult = {
    ...result,
    cwd: toPosixPath(result.cwd),
    configPath: result.configPath ? toPosixPath(result.configPath) : undefined,
    broken: result.broken.map((item) => ({
      ...item,
      file: toPosixPath(item.file),
    })),
    skipped: result.skipped.map((item) => ({
      ...item,
      file: toPosixPath(item.file),
    })),
    routes: result.routes.map((route) => ({
      ...route,
      source: route.source ? toPosixPath(route.source) : undefined,
    })),
  };

  return JSON.stringify(normalized, null, 2);
}
