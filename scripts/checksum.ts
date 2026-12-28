import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const name = process.platform === "win32" ? "bloop.exe" : "bloop";
if (process.platform === "darwin") {
  execFileSync("/usr/bin/codesign", ["--force", "--sign", "-", "dist/" + name]);
  execFileSync("/usr/bin/codesign", ["--verify", "--strict", "dist/" + name]);
}
const digest = createHash("sha256")
  .update(readFileSync("dist/" + name))
  .digest("hex");
writeFileSync("dist/SHA256SUMS", digest + "  " + name + "\n");
