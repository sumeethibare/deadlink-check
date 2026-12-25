import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

const PKG_ROOT = path.resolve(import.meta.dirname, "..");
const CLI_ENTRY = path.join(PKG_ROOT, "dist", "cli", "index.js");

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "deadlink-cli-"));
}

function writeFile(root: string, rel: string, content: string): void {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
}

describe("CLI", () => {
  const tempDirs: string[] = [];

  beforeAll(() => {
    if (!fs.existsSync(CLI_ENTRY)) {
      execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"], {
        cwd: PKG_ROOT,
        stdio: "pipe",
      });
    }
  });

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("prints help and exits with code 0", () => {
    const res = spawnSync(process.execPath, [CLI_ENTRY, "--help"], { encoding: "utf8" });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("deadlink-check");
    expect(res.stdout).toContain("--framework");
    expect(res.stdout).toContain("--json");
  });

  it("exits 0 when no broken links exist and outputs valid JSON with --json", () => {
    const dir = makeTempDir();
    tempDirs.push(dir);

    writeFile(dir, "pages/index.tsx", `export default () => <a href="/about">About</a>;`);
    writeFile(dir, "pages/about.tsx", `export default () => <a href="/">Home</a>;`);

    const res = spawnSync(
      process.execPath,
      [CLI_ENTRY, "--cwd", dir, "--framework", "next", "--json"],
      { encoding: "utf8" },
    );

    expect(res.status).toBe(0);
    const json = JSON.parse(res.stdout) as { framework: string; broken: unknown[] };
    expect(json.framework).toBe("next");
    expect(json.broken).toHaveLength(0);
  });

  it("exits 1 when broken links are found and suggests close matches", () => {
    const dir = makeTempDir();
    tempDirs.push(dir);

    writeFile(dir, "pages/index.tsx", `export default () => <a href="/setings">Settings</a>;`);
    writeFile(dir, "pages/settings.tsx", `export default () => null;`);

    const res = spawnSync(
      process.execPath,
      [CLI_ENTRY, "--cwd", dir, "--framework", "next", "--no-color"],
      { encoding: "utf8" },
    );

    expect(res.status).toBe(1);
    expect(res.stdout).toContain("/setings");
    expect(res.stdout).toContain("/settings");
  });

  it("exits 2 on invalid CLI arguments", () => {
    const res = spawnSync(
      process.execPath,
      [CLI_ENTRY, "--framework", "invalid"],
      { encoding: "utf8" },
    );
    expect(res.status).toBe(2);
    expect(res.stderr).toContain("Invalid --framework");
  });

  it("prints package version and exits 0 with --version", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "package.json"), "utf8")) as {
      version: string;
    };
    const res = spawnSync(process.execPath, [CLI_ENTRY, "--version"], { encoding: "utf8" });
    expect(res.status).toBe(0);
    expect(res.stdout.trim()).toBe(pkg.version);
  });

  it("exits 2 when --cwd does not exist", () => {
    const missingDir = path.join(os.tmpdir(), "deadlink-nonexistent-dir-99999");
    const res = spawnSync(process.execPath, [CLI_ENTRY, "--cwd", missingDir], { encoding: "utf8" });
    expect(res.status).toBe(2);
    expect(res.stderr).toContain("does not exist");
  });

  it("handles an empty --cwd directory cleanly with a warning and exit code 0", () => {
    const dir = makeTempDir();
    tempDirs.push(dir);
    const res = spawnSync(process.execPath, [CLI_ENTRY, "--cwd", dir, "--no-color"], { encoding: "utf8" });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("warning:");
  });

  it("exits 2 on malformed JSON config file", () => {
    const dir = makeTempDir();
    tempDirs.push(dir);
    writeFile(dir, "deadlink.config.json", "{ not valid json");
    const res = spawnSync(process.execPath, [CLI_ENTRY, "--cwd", dir], { encoding: "utf8" });
    expect(res.status).toBe(2);
    expect(res.stderr).toContain("Config error:");
  });
});
