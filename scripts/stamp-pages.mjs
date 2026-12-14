import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const outDir = path.join(root, "out");
const shimFile = readFileSync(path.join(root, "lib/historyShim.ts"), "utf8");
const match = shimFile.match(/HISTORY_SHIM = `([\s\S]*?)`;/);
if (!match) {
  throw new Error("Could not read the Office.js history shim.");
}
const shimTag = `<script>${match[1]}</script>`;

function stampHtml(file) {
  const html = readFileSync(file, "utf8");
  if (!html.includes("<head")) {
    throw new Error(`No <head> in ${file}`);
  }
  const headMatch = html.match(/<head[^>]*>/);
  if (!headMatch) throw new Error(`No <head> in ${file}`);
  const headAt = headMatch.index + headMatch[0].length;
  const alreadyFirst = html.slice(headAt, headAt + 80).includes("Matter Mail fix");
  const stamped = alreadyFirst ? html : html.replace(headMatch[0], `${headMatch[0]}${shimTag}`);
  if (!stamped.includes("history.pushState") || !stamped.includes("history.replaceState")) {
    throw new Error(`History shim missing after stamp: ${file}`);
  }
  writeFileSync(file, stamped);
}

function walkHtml(dir, found = []) {
  for (const entry of readdirSync(dir)) {
    const child = path.join(dir, entry);
    if (statSync(child).isDirectory()) walkHtml(child, found);
    else if (entry.endsWith(".html")) found.push(child);
  }
  return found;
}

for (const file of walkHtml(outDir)) stampHtml(file);

rmSync(path.join(root, "_next"), { recursive: true, force: true });
rmSync(path.join(root, "index.txt"), { force: true });

for (const entry of readdirSync(outDir)) {
  const from = path.join(outDir, entry);
  const to = path.join(root, entry);
  rmSync(to, { recursive: true, force: true });
  copyFileSyncOrDir(from, to);
}

mkdirSync(path.join(root, "404"), { recursive: true });
copyFileSync(path.join(root, "404.html"), path.join(root, "404/index.html"));

const index = readFileSync(path.join(root, "index.html"), "utf8");
const headStart = index.indexOf("<head");
const shimAt = index.indexOf("history.pushState");
if (headStart === -1 || shimAt === -1 || shimAt > index.indexOf("</head>")) {
  throw new Error("index.html is missing the Office.js history shim in <head>.");
}

function copyFileSyncOrDir(from, to) {
  if (statSync(from).isDirectory()) {
    mkdirSync(to, { recursive: true });
    for (const entry of readdirSync(from)) {
      copyFileSyncOrDir(path.join(from, entry), path.join(to, entry));
    }
    return;
  }
  mkdirSync(path.dirname(to), { recursive: true });
  copyFileSync(from, to);
}
