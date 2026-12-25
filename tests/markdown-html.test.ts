import { describe, expect, it } from "vitest";
import { parseLinksFromContent } from "../src/scanner/parse-links.js";

describe("HTML and Markdown link scanning", () => {
  it("extracts HTML href links and ignores HTML comments and script/style blocks", () => {
    const html = `<!doctype html>
<html>
  <head>
    <style>/* <a href="/style-fake">Nope</a> */</style>
    <script>const s = '<a href="/script-fake">Nope</a>';</script>
  </head>
  <body>
    <!-- <a href="/commented-out">Nope</a> -->
    <a href="/about">About</a>
    <a href='/contact'>Contact</a>
    <a href="https://example.com">External</a>
  </body>
</html>
`;
    const links = parseLinksFromContent("index.html", html);
    expect(links.map((l) => ({ raw: l.raw, kind: l.kind, line: l.line }))).toEqual([
      { raw: "/about", kind: "internal-absolute", line: 9 },
      { raw: "/contact", kind: "internal-absolute", line: 10 },
      { raw: "https://example.com", kind: "external", line: 11 },
    ]);
  });

  it("extracts Markdown links and ignores fenced code blocks, inline code, comments, and images", () => {
    const md = `# Docs

See [Pricing](/pricing) and [Guide](./guide.md "User Guide").
Image should be skipped: ![Logo](/images/logo.png).
Inline code should be skipped: \`[Fake](/fake-inline)\`.

\`\`\`md
[Fenced](/fake-fenced)
\`\`\`

<!-- [Commented](/fake-comment) -->
`;
    const links = parseLinksFromContent("README.md", md);
    expect(links.map((l) => ({ raw: l.raw, kind: l.kind, line: l.line }))).toEqual([
      { raw: "/pricing", kind: "internal-absolute", line: 3 },
      { raw: "./guide.md", kind: "internal-relative", line: 3 },
    ]);
  });

  it("parses both Markdown links and JSX Link components inside MDX files", () => {
    const mdx = `
# Welcome

Read [About](/about) or click <Link href="/dashboard">Dashboard</Link>.

\`\`\`tsx
<Link href="/ignored-code-block">Nope</Link>
\`\`\`
`;
    const links = parseLinksFromContent("content/intro.mdx", mdx);
    expect(links.map((l) => l.raw)).toEqual(["/about", "/dashboard"]);
  });

  it("parses Markdown links with balanced parens, titles with parens, reference links, and ignores data-href", () => {
    const md = `# Wiki

See [Foo](/wiki/Foo_(bar)) and [About](/about "More (info)").
Also [Read Docs][docs] and ![Logo][logo].
<a data-href="/not-a-link" href="/real-html">Real</a>

[docs]: /guides/start "Getting Started"
[logo]: /images/logo.png
`;
    const links = parseLinksFromContent("docs/wiki.md", md);
    expect(links.map((l) => ({ raw: l.raw, kind: l.kind, tag: l.tag }))).toEqual([
      { raw: "/wiki/Foo_(bar)", kind: "internal-absolute", tag: "md-link" },
      { raw: "/about", kind: "internal-absolute", tag: "md-link" },
      { raw: "/real-html", kind: "internal-absolute", tag: "a" },
      { raw: "/guides/start", kind: "internal-absolute", tag: "md-ref-link" },
    ]);
  });

  it("ignores data-href and handles quoted > inside HTML anchor tags", () => {
    const html = `<a data-href="/fake" title="1 > 2" href="/valid">OK</a>`;
    const links = parseLinksFromContent("index.html", html);
    expect(links.map((l) => l.raw)).toEqual(["/valid"]);
  });
});
