import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkProject } from "../src/core/check-project.js";
import { discoverViteRoutes, readViteConfig } from "../src/routes/vite-config.js";

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "deadlink-vite-"));
}

function writeFile(root: string, rel: string, content: string): void {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
}

describe("Vite config and route discovery", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("extracts base from vite.config.ts and static routes from router file", () => {
    const dir = makeTempDir();
    tempDirs.push(dir);

    writeFile(
      dir,
      "vite.config.ts",
      `import { defineConfig } from "vite";
export default defineConfig({
  base: "/portal/",
});
`,
    );

    writeFile(
      dir,
      "src/router.tsx",
      `export const router = [
  { path: "/" },
  {
    path: "/dashboard",
    children: [
      { path: "settings" },
      { path: "users/:id" },
    ],
  },
  { path: "*" },
];
`,
    );

    const viteInfo = readViteConfig(dir);
    expect(viteInfo.basePath).toBe("/portal");

    const routes = discoverViteRoutes(dir);
    expect(routes.map((r) => r.pattern)).toEqual([
      "/",
      "/dashboard",
      "/dashboard/settings",
      "/dashboard/users/:id",
    ]);
  });

  it("checks a Vite project with explicit route manifest and basePath", async () => {
    const dir = makeTempDir();
    tempDirs.push(dir);

    writeFile(
      dir,
      "vite.config.ts",
      `export default { base: "/app/" };`,
    );

    writeFile(
      dir,
      "src/Nav.tsx",
      `export function Nav() {
  return (
    <nav>
      <a href="/app/">Home</a>
      <a href="/app/pricing">Pricing</a>
      <a href="/app/missing">Missing</a>
    </nav>
  );
}
`,
    );

    const result = await checkProject({
      cwd: dir,
      framework: "vite",
      routes: ["/", "/pricing"],
    });

    expect(result.framework).toBe("vite");
    expect(result.broken).toHaveLength(1);
    expect(result.broken[0]?.raw).toBe("/app/missing");
  });
});
