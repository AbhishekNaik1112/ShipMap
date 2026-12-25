import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, "..");

function ensureCopy(srcRelative, destRelative) {
  const srcPath = path.join(webRoot, srcRelative);
  const destPath = path.join(webRoot, destRelative);
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Required static runtime asset not found: ${srcPath}`);
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.copyFileSync(srcPath, destPath);
}

ensureCopy(
  "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
  "public/pdfjs/pdf.worker.min.mjs"
);
ensureCopy(
  "node_modules/@electric-sql/pglite/dist/pglite.wasm",
  "public/wasm/pglite/pglite.wasm"
);
ensureCopy(
  "node_modules/@electric-sql/pglite/dist/pglite.data",
  "public/wasm/pglite/pglite.data"
);

console.log(
  "[copy-assets] Copied pdf.worker.min.mjs, pglite.wasm, and pglite.data into public/."
);
