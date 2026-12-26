import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const name = process.platform === "win32" ? "bloop.exe" : "bloop";
const digest = createHash("sha256")
  .update(readFileSync("dist/" + name))
  .digest("hex");
writeFileSync("dist/SHA256SUMS", digest + "  " + name + "\n");
