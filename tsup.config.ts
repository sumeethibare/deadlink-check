import { defineConfig } from "tsup";

export default defineConfig([
  {
    entry: {
      index: "src/index.ts",
    },
    format: ["esm"],
    dts: true,
    clean: true,
    sourcemap: true,
    target: "node18",
    platform: "node",
    external: ["typescript"],
  },
  {
    entry: {
      "cli/index": "src/cli/index.ts",
    },
    format: ["esm"],
    dts: false,
    clean: false,
    sourcemap: true,
    target: "node18",
    platform: "node",
    external: ["typescript"],
    banner: {
      js: "#!/usr/bin/env node",
    },
  },
]);
