import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const srcWasm = path.join(rootDir, "node_modules", "sql.js", "dist", "sql-wasm.wasm");
const destDir = path.join(rootDir, "public", "wasm");
const destWasm = path.join(destDir, "sql-wasm.wasm");

if (!fs.existsSync(srcWasm)) {
  throw new Error(`Missing sql.js WASM asset at ${srcWasm}. Run npm install first.`);
}

fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(srcWasm, destWasm);
console.log(`Copied sql-wasm.wasm -> ${path.relative(rootDir, destWasm)}`);
