import { describe, expect, it } from "vitest";
import { classifyLink, parseLinksFromContent } from "../src/scanner/parse-links.js";

describe("classifyLink", () => {
  it("classifies all supported link kinds", () => {
    expect(classifyLink("/pricing")).toBe("internal-absolute");
    expect(classifyLink("/dashboard/settings?tab=1#top")).toBe("internal-absolute");
    expect(classifyLink("./about")).toBe("internal-relative");
    expect(classifyLink("../docs")).toBe("internal-relative");
    expect(classifyLink("contact")).toBe("internal-relative");
    expect(classifyLink("https://example.com")).toBe("external");
    expect(classifyLink("http://example.com/path")).toBe("external");
    expect(classifyLink("//cdn.example.com/a")).toBe("external");
    expect(classifyLink("#section")).toBe("hash");
    expect(classifyLink("")).toBe("hash");
    expect(classifyLink("mailto:hello@example.com")).toBe("protocol");
    expect(classifyLink("tel:+1234567890")).toBe("protocol");
    expect(classifyLink("sms:+15551234567")).toBe("protocol");
    expect(classifyLink("blob:https://example.com/1234")).toBe("protocol");
    expect(classifyLink("javascript:void(0)")).toBe("protocol");
    expect(classifyLink("data:text/plain;base64,abc")).toBe("protocol");
    expect(classifyLink("   ")).toBe("hash");
    expect(classifyLink("dynamicUrl", true)).toBe("dynamic");
  });
});

describe("parseLinksFromContent (TS/JS/JSX/TSX AST)", () => {
  it("extracts literal href and to attributes with accurate 1-based locations", () => {
    const code = [
      `import Link from "next/link";`,
      `export function Nav() {`,
      `  return (`,
      `    <nav>`,
      `      <a href="/about">About</a>`,
      `      <Link href="/pricing">Pricing</Link>`,
      `      <NavLink to="/docs">Docs</NavLink>`,
      `      <Link href={"/contact"}>Contact</Link>`,
      `      <Link href={\`/faq\`}>FAQ</Link>`,
      `    </nav>`,
      `  );`,
      `}`,
    ].join("\n");

    const links = parseLinksFromContent("src/Nav.tsx", code);
    expect(links).toHaveLength(5);
    expect(links.map((l) => ({ raw: l.raw, kind: l.kind, line: l.line, tag: l.tag, attr: l.attribute }))).toEqual([
      { raw: "/about", kind: "internal-absolute", line: 5, tag: "a", attr: "href" },
      { raw: "/pricing", kind: "internal-absolute", line: 6, tag: "Link", attr: "href" },
      { raw: "/docs", kind: "internal-absolute", line: 7, tag: "NavLink", attr: "to" },
      { raw: "/contact", kind: "internal-absolute", line: 8, tag: "Link", attr: "href" },
      { raw: "/faq", kind: "internal-absolute", line: 9, tag: "Link", attr: "href" },
    ]);
    expect(links[0]?.column).toBe(15);
  });

  it("marks dynamic expressions as dynamic instead of breaking", () => {
    const code = `
      export function UserLinks({ id, url }: { id: string; url: string }) {
        return (
          <div>
            <Link href={\`/users/\${id}\`}>Profile</Link>
            <a href={url}>External</a>
            <NavLink to={id ? "/a" : "/b"}>Cond</NavLink>
          </div>
        );
      }
    `;
    const links = parseLinksFromContent("src/UserLinks.tsx", code);
    expect(links).toHaveLength(3);
    expect(links.every((l) => l.kind === "dynamic" && l.dynamic === true)).toBe(true);
  });

  it("ignores JS/TS comments and unrelated string literals", () => {
    const code = `
      // <a href="/commented-out-link">Nope</a>
      /*
        <Link href="/block-comment-link">Nope</Link>
      */
      const fake = '<a href="/string-literal-link">Nope</a>';
      const path = "/not-a-jsx-link";
      const obj = { href: "/not-an-anchor" };
      export function Comp() {
        return (
          <div>
            {/* <Link href="/jsx-comment-link">Nope</Link> */}
            <a href="/real-link">Real</a>
          </div>
        );
      }
    `;
    const links = parseLinksFromContent("src/Comp.tsx", code);
    expect(links).toHaveLength(1);
    expect(links[0]?.raw).toBe("/real-link");
  });

  it("supports custom configured linkComponents", () => {
    const code = `
      export function CTA() {
        return (
          <>
            <CustomLink href="/signup">Sign up</CustomLink>
            <RouterLink to="/login">Login</RouterLink>
            <IgnoredCard href="/ignored">No</IgnoredCard>
          </>
        );
      }
    `;
    const links = parseLinksFromContent("src/CTA.jsx", code, {
      linkComponents: ["CustomLink", "RouterLink"],
    });
    expect(links.map((l) => l.raw)).toEqual(["/signup", "/login"]);
  });

  it("handles single-quoted JSX expressions, static template literals, whitespace href, and <Link as href>", () => {
    const code = `
      export function EdgeLinks() {
        return (
          <>
            <Link href={'/single'}>Single</Link>
            <Link href={\`/template-static\`}>Template</Link>
            <Link href="/posts/[slug]" as="/posts/hello">Post</Link>
            <a href="   ">Whitespace</a>
            <a href="">Empty</a>
            <a href="sms:+15551234567">SMS</a>
            <a href="blob:https://example.com/id">Blob</a>
            <a href="//cdn.example.com/file.js">ProtoRel</a>
          </>
        );
      }
    `;
    const links = parseLinksFromContent("src/EdgeLinks.tsx", code);
    expect(links.map((l) => ({ raw: l.raw, kind: l.kind }))).toEqual([
      { raw: "/single", kind: "internal-absolute" },
      { raw: "/template-static", kind: "internal-absolute" },
      { raw: "/posts/[slug]", kind: "internal-absolute" },
      { raw: "   ", kind: "hash" },
      { raw: "", kind: "hash" },
      { raw: "sms:+15551234567", kind: "protocol" },
      { raw: "blob:https://example.com/id", kind: "protocol" },
      { raw: "//cdn.example.com/file.js", kind: "external" },
    ]);
  });
});
