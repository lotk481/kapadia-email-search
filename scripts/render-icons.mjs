import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const svgPath = path.join(root, "public/icon.svg");
const svg = readFileSync(svgPath);
const assets = path.join(root, "public/assets");
mkdirSync(assets, { recursive: true });
copyFileSync(svgPath, path.join(assets, "icon.svg"));

for (const size of [16, 32, 64, 80, 128]) {
  await sharp(svg, { density: 384 })
    .resize(size, size)
    .png()
    .toFile(path.join(assets, `icon-${size}.png`));
}
