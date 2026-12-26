import { zipSync, type Zippable } from "fflate";
import { createHash } from "node:crypto";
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

const executable = readFileSync("dist/bloop-mac");
const digest = createHash("sha256").update(executable).digest("hex");
writeFileSync(
  output + "/bloop-mac.zip",
  zipSync(
    {
      "bloop-mac/bloop": [executable, { os: 3, attrs: (0o100755 << 16) >>> 0 }],
      "bloop-mac/SHA256SUMS": new TextEncoder().encode(digest + "  bloop\n"),
    },
    { level: 5 },
  ),
);
