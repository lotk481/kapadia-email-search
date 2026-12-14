import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HISTORY_SHIM } from "@/lib/historyShim";

const ROOT = path.resolve(__dirname, "..");

function sourceFiles(dir: string): string[] {
  const full = path.join(ROOT, dir);
  const found: string[] = [];
  for (const entry of readdirSync(full)) {
    const child = path.join(full, entry);
    const stat = statSync(child);
    if (stat.isDirectory()) {
      if (entry === "node_modules" || entry === ".next" || entry === "out" || entry === "_next") {
        continue;
      }
      found.push(...sourceFiles(path.relative(ROOT, child)));
      continue;
    }
    if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(entry)) continue;
    if (/\.(ts|tsx|js|mjs|css|svg|html|json|xml)$/.test(entry)) found.push(child);
  }
  return found;
}

describe("shipped source", () => {
  it("keeps the Office.js history shim that restores pushState and replaceState", () => {
    expect(HISTORY_SHIM).toContain("history.pushState");
    expect(HISTORY_SHIM).toContain('guard("replaceState")');
    expect(HISTORY_SHIM).toContain("Object.defineProperty");
    expect(HISTORY_SHIM).toContain("Office.js sets history.pushState and history.replaceState to null");
  });

  it("draws the search mark as scales whose pans read as binoculars", () => {
    const svg = readFileSync(path.join(ROOT, "public/icon.svg"), "utf8");
    const icon = readFileSync(path.join(ROOT, "components/icons.tsx"), "utf8");
    for (const source of [svg, icon]) {
      expect(source.match(/<circle/g)?.length).toBeGreaterThanOrEqual(4);
      expect(source).toContain("M10.45 14.3h3.1");
      expect(source).toMatch(/4\.35/);
    }
  });

  it("does not ship sample matters, sample mode, or demo fixtures", () => {
    const files = ["app", "components", "lib", "public", "scripts"].flatMap(sourceFiles);
    const banned = [
      "Sample data",
      "Sample matters",
      "mode-demo",
      "fictional New Jersey",
      "kapadia.mode.v1",
    ];
    const hits: string[] = [];
    for (const file of files) {
      if (file.endsWith(`${path.sep}sourceGuard.test.ts`)) continue;
      const text = readFileSync(file, "utf8");
      for (const phrase of banned) {
        if (text.includes(phrase)) hits.push(`${path.relative(ROOT, file)} contains “${phrase}”`);
      }
    }
    expect(hits).toEqual([]);
  });
});
