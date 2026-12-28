import { zipSync, type Zippable } from "fflate";
import { rmSync } from "node:fs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const output = "site/downloads";
mkdirSync(output, { recursive: true });

// Bundle only CLI sources, never the deployment environment or generated files.
const source: Zippable = {};
const files = new Bun.Glob("{src,scripts,tests,examples}/**/*.{ts,sh,json,md}");
for (const path of [
  "package.json",
  "bun.lock",
  "tsconfig.json",
  "index.ts",
  ...files.scanSync({ onlyFiles: true }),
]) {
  source["bloop-source/" + path] = readFileSync(path);
}
writeFileSync(output + "/bloop-source.zip", zipSync(source));

rmSync(output + "/bloop-mac.zip", { force: true });
