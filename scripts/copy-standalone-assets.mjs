import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const standaloneDir = path.join(rootDir, ".next", "standalone");

function copyDirectoryContents(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) {
    return 0;
  }
  fs.mkdirSync(destDir, { recursive: true });
  let copiedCount = 0;

  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copiedCount += copyDirectoryContents(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
      copiedCount += 1;
    }
  }

  return copiedCount;
}

if (!fs.existsSync(standaloneDir)) {
  console.log("Skipped standalone asset sync (.next/standalone not present).");
  process.exit(0);
}

const staticSrc = path.join(rootDir, ".next", "static");
const staticDest = path.join(standaloneDir, ".next", "static");
const publicSrc = path.join(rootDir, "public");
const publicDest = path.join(standaloneDir, "public");

const staticFiles = copyDirectoryContents(staticSrc, staticDest);
const publicFiles = copyDirectoryContents(publicSrc, publicDest);

console.log(
  `Synced standalone assets: ${staticFiles} static file(s), ${publicFiles} public file(s).`
);
