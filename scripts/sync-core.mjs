// 将 packages/core/src/* 同步至 apps/forge-app/src/core/ 与 apps/remote-agent/src/core/
// 避免 Forge/Worker 独立打包时越出应用根目录引用失败
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const srcDir = path.join(rootDir, "packages", "core", "src");
const targets = [
  path.join(rootDir, "apps", "forge-app", "src", "core"),
  path.join(rootDir, "apps", "remote-agent", "src", "core")
];

const checkOnly = process.argv.includes("--check");
const files = fs.readdirSync(srcDir).filter((f) => f.endsWith(".js"));

let drifts = 0;

for (const targetDir of targets) {
  if (!checkOnly) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  for (const file of files) {
    const srcContent = fs.readFileSync(path.join(srcDir, file), "utf8");
    const destPath = path.join(targetDir, file);
    if (checkOnly) {
      const destContent = fs.existsSync(destPath) ? fs.readFileSync(destPath, "utf8") : null;
      if (destContent !== srcContent) {
        console.error(`[DRIFT] ${path.relative(rootDir, destPath)} differs from packages/core/src/${file}`);
        drifts += 1;
      }
    } else {
      fs.writeFileSync(destPath, srcContent, "utf8");
    }
  }
}

if (checkOnly) {
  if (drifts > 0) {
    console.error(`Core sync check failed with ${drifts} drift(s). Run: npm run sync:core`);
    process.exit(1);
  }
  console.log(`[OK] Verified ${files.length} core files synced across ${targets.length} app bundles.`);
} else {
  console.log(`[OK] Synced ${files.length} core files into ${targets.length} app bundles.`);
}
