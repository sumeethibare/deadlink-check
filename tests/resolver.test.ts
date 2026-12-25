import { describe, expect, it } from "vitest";
import type { RouteEntry } from "../src/config/types.js";
import {
  normalizeRoutePath,
  parsePatternSegments,
  splitPathSegments,
  stripBasePath,
  stripQueryAndHash,
} from "../src/resolver/normalize-url.js";
import {
  findBestSuggestion,
  isPathIgnored,
  matchPatternToPath,
  resolveLocalLink,
} from "../src/resolver/resolve-local-link.js";

function makeRoute(pattern: string, kind: RouteEntry["kind"] = "page"): RouteEntry {
  const { segments, isDynamic } = parsePatternSegments(pattern);
  return { pattern, kind, segments, isDynamic };
}

describe("URL normalization and resolution", () => {
  it("normalizes Windows backslashes, query strings, hashes, and duplicate slashes", () => {
    expect(stripQueryAndHash("/pricing?plan=pro#faq")).toBe("/pricing");
    expect(normalizeRoutePath("dashboard\\settings\\")).toBe("/dashboard/settings");
    expect(normalizeRoutePath("//docs///intro/")).toBe("/docs/intro");
    expect(normalizeRoutePath("/")).toBe("/");
    expect(stripBasePath("/app/about", "/app")).toEqual({ path: "/about", matched: true });
    expect(stripBasePath("/app", "/app")).toEqual({ path: "/", matched: true });
    expect(stripBasePath("/other", "/app")).toEqual({ path: "/other", matched: false });
  });

  it("matches static, dynamic, catch-all, and optional catch-all patterns", () => {
    expect(
      matchPatternToPath(parsePatternSegments("/blog/[slug]").segments, splitPathSegments("/blog/hello-world")),
    ).toBe(true);
    expect(
      matchPatternToPath(parsePatternSegments("/blog/[slug]").segments, splitPathSegments("/blog")),
    ).toBe(false);
    expect(
      matchPatternToPath(parsePatternSegments("/docs/[...slug]").segments, splitPathSegments("/docs/a/b/c")),
    ).toBe(true);
    expect(
      matchPatternToPath(parsePatternSegments("/docs/[...slug]").segments, splitPathSegments("/docs")),
    ).toBe(false);
    expect(
      matchPatternToPath(parsePatternSegments("/shop/[[...cat]]").segments, splitPathSegments("/shop")),
    ).toBe(true);
    expect(
      matchPatternToPath(parsePatternSegments("/shop/[[...cat]]").segments, splitPathSegments("/shop/shoes/running")),
    ).toBe(true);
  });

  it("suggests close typo matches using Levenshtein distance", () => {
    const routes = [
      makeRoute("/"),
      makeRoute("/dashboard/settings"),
      makeRoute("/pricing"),
    ];
    expect(findBestSuggestion("/dashboard/setting", routes)).toBe("/dashboard/settings");
    expect(findBestSuggestion("/prcing", routes)).toBe("/pricing");
    expect(findBestSuggestion("/completely-unrelated-page-xyz", routes)).toBeUndefined();
  });

  it("handles ignorePaths exact, prefix, and glob rules", () => {
    const rules = ["/legacy", "/api/*", "/admin/**"];
    expect(isPathIgnored("/legacy", rules)).toBe(true);
    expect(isPathIgnored("/legacy/old-page", rules)).toBe(true);
    expect(isPathIgnored("/api/health", rules)).toBe(true);
    expect(isPathIgnored("/admin/users/123", rules)).toBe(true);
    expect(isPathIgnored("/pricing", rules)).toBe(false);
  });

  it("resolves aliases, redirects, rewrites, query strings, and typo suggestions", () => {
    const routes = [
      makeRoute("/"),
      makeRoute("/dashboard/settings"),
      makeRoute("/old-about", "alias"),
      makeRoute("/legacy-home", "redirect"),
      makeRoute("/proxy/data", "rewrite"),
    ];

    const ctx = { cwd: "/tmp/project", routes, ignorePaths: ["/ignored"] };

    expect(
      resolveLocalLink(
        { raw: "/dashboard/settings?tab=billing#top", file: "/tmp/project/a.tsx", line: 1, column: 1, kind: "internal-absolute" },
        ctx,
      ).status,
    ).toBe("valid");

    expect(
      resolveLocalLink(
        { raw: "/old-about", file: "/tmp/project/a.tsx", line: 1, column: 1, kind: "internal-absolute" },
        ctx,
      ).status,
    ).toBe("valid");

    expect(
      resolveLocalLink(
        { raw: "/legacy-home", file: "/tmp/project/a.tsx", line: 1, column: 1, kind: "internal-absolute" },
        ctx,
      ).status,
    ).toBe("valid");

    expect(
      resolveLocalLink(
        { raw: "/proxy/data", file: "/tmp/project/a.tsx", line: 1, column: 1, kind: "internal-absolute" },
        ctx,
      ).status,
    ).toBe("valid");

    expect(
      resolveLocalLink(
        { raw: "/ignored/foo", file: "/tmp/project/a.tsx", line: 1, column: 1, kind: "internal-absolute" },
        ctx,
      ).status,
    ).toBe("ignored");

    const typo = resolveLocalLink(
      { raw: "/dashboard/setting", file: "/tmp/project/a.tsx", line: 1, column: 1, kind: "internal-absolute" },
      ctx,
    );
    expect(typo.status).toBe("broken");
    expect(typo.suggestion).toBe("/dashboard/settings");
  });

  it("handles Next.js :slug* / :slug+ rewrite patterns, dynamic empty segments, URL encoding, and basePath + trailingSlash", () => {
    expect(
      matchPatternToPath(parsePatternSegments("/docs/:slug*").segments, splitPathSegments("/docs")),
    ).toBe(true);
    expect(
      matchPatternToPath(parsePatternSegments("/docs/:slug*").segments, splitPathSegments("/docs/a/b")),
    ).toBe(true);
    expect(
      matchPatternToPath(parsePatternSegments("/guides/:slug+").segments, splitPathSegments("/guides")),
    ).toBe(false);
    expect(
      matchPatternToPath(parsePatternSegments("/guides/:slug+").segments, splitPathSegments("/guides/start")),
    ).toBe(true);
    expect(
      matchPatternToPath(parsePatternSegments("/blog/[id]").segments, splitPathSegments("/blog/")),
    ).toBe(false);
    expect(normalizeRoutePath("/about%20us")).toBe("/about us");

    const routes = [
      makeRoute("/"),
      makeRoute("/pricing"),
      makeRoute("/about us"),
    ];

    // basePath + trailingSlash: true
    const ctxTrue = { cwd: "/tmp/project", routes, basePath: "/app", trailingSlash: true as const };
    expect(
      resolveLocalLink(
        { raw: "/app/pricing/", file: "/tmp/project/a.tsx", line: 1, column: 1, kind: "internal-absolute" },
        ctxTrue,
      ).status,
    ).toBe("valid");
    const missingSlash = resolveLocalLink(
      { raw: "/app/pricing", file: "/tmp/project/a.tsx", line: 1, column: 1, kind: "internal-absolute" },
      ctxTrue,
    );
    expect(missingSlash.status).toBe("broken");
    expect(missingSlash.suggestion).toBe("/app/pricing/");
    expect(
      resolveLocalLink(
        { raw: "/app/about%20us/", file: "/tmp/project/a.tsx", line: 1, column: 1, kind: "internal-absolute" },
        ctxTrue,
      ).status,
    ).toBe("valid");

    // basePath + trailingSlash: false
    const ctxFalse = { cwd: "/tmp/project", routes, basePath: "/app", trailingSlash: false as const };
    expect(
      resolveLocalLink(
        { raw: "/app/pricing", file: "/tmp/project/a.tsx", line: 1, column: 1, kind: "internal-absolute" },
        ctxFalse,
      ).status,
    ).toBe("valid");
    const extraSlash = resolveLocalLink(
      { raw: "/app/pricing/", file: "/tmp/project/a.tsx", line: 1, column: 1, kind: "internal-absolute" },
      ctxFalse,
    );
    expect(extraSlash.status).toBe("broken");
    expect(extraSlash.suggestion).toBe("/app/pricing");
  });
});
