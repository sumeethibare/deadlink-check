import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { discoverNextAppRoutes } from "../src/routes/next-app-router.js";
import { discoverNextPagesRoutes } from "../src/routes/next-pages-router.js";

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "deadlink-next-"));
}

function writeFile(root: string, rel: string, content = "export default null;\n"): void {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
}

describe("Next.js route discovery", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("discovers Next.js App Router static, dynamic, catch-all, optional catch-all, route groups, parallel routes, and API routes", () => {
    const dir = makeTempDir();
    tempDirs.push(dir);

    writeFile(dir, "src/app/page.tsx");
    writeFile(dir, "src/app/(marketing)/pricing/page.tsx");
    writeFile(dir, "src/app/dashboard/settings/page.tsx");
    writeFile(dir, "src/app/blog/[slug]/page.tsx");
    writeFile(dir, "src/app/docs/[...slug]/page.tsx");
    writeFile(dir, "src/app/shop/[[...categories]]/page.tsx");
    writeFile(dir, "src/app/@modal/login/page.tsx");
    writeFile(dir, "src/app/@modal/(.)photo/[id]/page.tsx");
    writeFile(dir, "src/app/_components/button.tsx");
    writeFile(dir, "src/app/api/health/route.ts");

    const routes = discoverNextAppRoutes(dir);
    const patterns = routes.map((r) => ({ pattern: r.pattern, kind: r.kind, isDynamic: r.isDynamic }));

    expect(patterns).toContainEqual({ pattern: "/", kind: "page", isDynamic: false });
    expect(patterns).toContainEqual({ pattern: "/pricing", kind: "page", isDynamic: false });
    expect(patterns).toContainEqual({ pattern: "/dashboard/settings", kind: "page", isDynamic: false });
    expect(patterns).toContainEqual({ pattern: "/blog/[slug]", kind: "page", isDynamic: true });
    expect(patterns).toContainEqual({ pattern: "/docs/[...slug]", kind: "page", isDynamic: true });
    expect(patterns).toContainEqual({ pattern: "/shop/[[...categories]]", kind: "page", isDynamic: true });
    expect(patterns).toContainEqual({ pattern: "/login", kind: "page", isDynamic: false });
    expect(patterns).toContainEqual({ pattern: "/api/health", kind: "api", isDynamic: false });

    // Private folders and intercepting routes should be ignored.
    expect(routes.some((r) => r.pattern.includes("_components"))).toBe(false);
    expect(routes.some((r) => r.pattern.includes("photo"))).toBe(false);
  });

  it("discovers nested Next.js App Router route groups without adding URL segments", () => {
    const dir = makeTempDir();
    tempDirs.push(dir);

    writeFile(dir, "src/app/(marketing)/(landing)/page.tsx");
    writeFile(dir, "src/app/(marketing)/(landing)/features/page.tsx");
    writeFile(dir, "src/app/(app)/(dashboard)/settings/page.tsx");

    const routes = discoverNextAppRoutes(dir);
    expect(routes.map((r) => r.pattern)).toEqual([
      "/settings",
      "/features",
      "/",
    ]);
  });

  it("discovers Next.js Pages Router routes and skips _app/_document/_error", () => {
    const dir = makeTempDir();
    tempDirs.push(dir);

    writeFile(dir, "pages/index.tsx");
    writeFile(dir, "pages/_app.tsx");
    writeFile(dir, "pages/_document.tsx");
    writeFile(dir, "pages/_error.tsx");
    writeFile(dir, "pages/about.tsx");
    writeFile(dir, "pages/blog/index.tsx");
    writeFile(dir, "pages/blog/[id].tsx");
    writeFile(dir, "pages/docs/[...slug].tsx");
    writeFile(dir, "pages/api/users.ts");

    const routes = discoverNextPagesRoutes(dir);
    const patterns = routes.map((r) => ({ pattern: r.pattern, kind: r.kind }));

    expect(patterns).toEqual([
      { pattern: "/about", kind: "page" },
      { pattern: "/api/users", kind: "api" },
      { pattern: "/blog/[id]", kind: "page" },
      { pattern: "/blog", kind: "page" },
      { pattern: "/docs/[...slug]", kind: "page" },
      { pattern: "/", kind: "page" },
    ]);
  });
});
