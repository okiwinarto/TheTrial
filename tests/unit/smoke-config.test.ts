// tests/unit/smoke-config.test.ts
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("project foundation", () => {
  it("configures standalone webpack build, public wasm, and dark arena tokens", () => {
    const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
    expect(pkg.scripts.build).toContain("next build --webpack");
    expect(fs.existsSync(path.join("public", "wasm", "sql-wasm.wasm"))).toBe(true);
    const css = fs.readFileSync(path.join("src", "app", "globals.css"), "utf8");
    expect(css).toContain("#090B0E");
    expect(css).toContain("#242C37");
  });
});
