import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkProject } from "../src/core/check-project.js";

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "deadlink-project-"));
}

function writeFile(root: string, rel: string, content: string): void {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
}

describe("checkProject integration", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("checks a full Next.js App Router fixture with assets, dynamic links, aliases, redirects, rewrites, ignorePaths, and ignored dirs", async () => {
    const dir = makeTempDir();
    tempDirs.push(dir);

    writeFile(dir, "public/images/logo.png", "png");
    writeFile(dir, "src/app/page.tsx", `
      import Link from "next/link";
      export default function Home({ slug }: { slug: string }) {
        return (
          <main>
            <Link href="/pricing">Pricing</Link>
            <Link href="/dashboard/settings?tab=general#top">Settings</Link>
            <Link href="/dashboard/setting">Typo</Link>
            <Link href="/blog/hello-world">Dynamic route match</Link>
            <Link href="/old-about">Alias</Link>
            <Link href="/legacy-promo">Redirect</Link>
            <Link href="/proxy/api">Rewrite</Link>
            <Link href="/ignored-area/page">Ignored path</Link>
            <Link href="/images/logo.png">Asset</Link>
            <Link href={\`/blog/\${slug}\`}>Dynamic expr</Link>
            <a href="https://example.com">External</a>
            <a href="#top">Hash</a>
            <a href="mailto:test@example.com">Mail</a>
            <a href="tel:+15551234567">Tel</a>
          </main>
        );
      }
    `);
    writeFile(dir, "src/app/(marketing)/pricing/page.tsx", "export default function Pricing() { return null; }");
    writeFile(dir, "src/app/dashboard/settings/page.tsx", "export default function Settings() { return null; }");
    writeFile(dir, "src/app/blog/[slug]/page.tsx", "export default function Post() { return null; }");

    // Ignored directories should never be scanned.
    writeFile(dir, "node_modules/pkg/index.js", `export const bad = () => <a href="/should-not-scan" />;`);
    writeFile(dir, ".next/server/page.js", `export const bad = () => <a href="/should-not-scan-2" />;`);
    writeFile(dir, "dist/bundle.js", `export const bad = () => <a href="/should-not-scan-3" />;`);

    // Config file
    writeFile(
      dir,
      "deadlink.config.json",
      JSON.stringify({
        aliases: { "/old-about": "/pricing" },
        redirects: [{ source: "/legacy-promo", destination: "/pricing" }],
        rewrites: [{ source: "/proxy/api", destination: "/pricing" }],
        ignorePaths: ["/ignored-area"],
      }),
    );

    const result = await checkProject({ cwd: dir });

    expect(result.framework).toBe("next");
    expect(result.broken).toHaveLength(1);
    expect(result.broken[0]?.raw).toBe("/dashboard/setting");
    expect(result.broken[0]?.suggestion).toBe("/dashboard/settings");
    expect(result.skipped.some((s) => s.kind === "dynamic")).toBe(true);
    expect(result.skipped.some((s) => s.kind === "external")).toBe(true);
    expect(result.skipped.some((s) => s.kind === "hash")).toBe(true);
    expect(result.skipped.some((s) => s.kind === "protocol")).toBe(true);
  });

  it("resolves relative links in static HTML and Markdown projects", async () => {
    const dir = makeTempDir();
    tempDirs.push(dir);

    writeFile(dir, "index.html", `
      <a href="./about.html">About</a>
      <a href="./missing.html">Missing</a>
    `);
    writeFile(dir, "about.html", `<a href="./index.html">Home</a>`);
    writeFile(dir, "docs/guide.md", `[Back](../about.html)`);

    const result = await checkProject({ cwd: dir, framework: "static" });
    expect(result.framework).toBe("static");
    expect(result.broken).toHaveLength(1);
    expect(result.broken[0]?.raw).toBe("./missing.html");
  });

  it("resolves relative .md links including URL-encoded names and blocks path traversal outside cwd", async () => {
    const outer = makeTempDir();
    tempDirs.push(outer);
    const project = path.join(outer, "site");
    fs.mkdirSync(project, { recursive: true });
    writeFile(outer, "secret.md", "outside");

    writeFile(project, "docs/guide.md", [
      "[API](../api/index.md)",
      "[Spaced](./my%20doc.md)",
      "[Escape](../../secret.md)",
      "[Bad](./nope.md)",
    ].join("\n"));
    writeFile(project, "docs/my doc.md", "# Spaced");
    writeFile(project, "api/index.md", "# API");

    const result = await checkProject({ cwd: project, framework: "static" });
    expect(result.broken.map((b) => b.raw)).toEqual(["../../secret.md", "./nope.md"]);
  });

  it("prevents false positives for aliases, :slug* rewrites, optional catch-all routes, and dynamic expressions", async () => {
    const dir = makeTempDir();
    tempDirs.push(dir);

    writeFile(dir, "src/app/page.tsx", `
      import Link from "next/link";
      export default function Home({ id }: { id: string }) {
        return (
          <nav>
            <Link href="/opt">Optional base</Link>
            <Link href="/opt/a/b">Optional nested</Link>
            <Link href="/req">Required base broken</Link>
            <Link href="/req/a">Required nested ok</Link>
            <Link href="/alias-ok">Alias</Link>
            <Link href="/docs">Rewrite base</Link>
            <Link href="/docs/x/y">Rewrite nested</Link>
            <Link href={\`/blog/\${id}\`}>Dynamic</Link>
            <Link href={"/opt"}>JSX expr</Link>
            <Link href={\`/opt/sub\`}>Static template</Link>
          </nav>
        );
      }
    `);
    writeFile(dir, "src/app/opt/[[...slug]]/page.tsx", "export default () => null;");
    writeFile(dir, "src/app/req/[...slug]/page.tsx", "export default () => null;");
    writeFile(
      dir,
      "deadlink.config.json",
      JSON.stringify({
        aliases: { "/alias-ok": "/opt" },
        rewrites: [{ source: "/docs/:slug*", destination: "/opt/:slug*" }],
      }),
    );

    const result = await checkProject({ cwd: dir });
    expect(result.broken.map((b) => b.raw)).toEqual(["/req"]);
  });
});
