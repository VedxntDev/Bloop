import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir, cpus, platform } from "node:os";
import { execFileSync } from "node:child_process";
import { GitService } from "../src/git/git.service";
const root = mkdtempSync(join(tmpdir(), "bloop-bench-"));
try {
  const g = new GitService(root);
  g.run(["init", "-b", "main"]);
  for (let i = 0; i < 10000; i++) writeFileSync(join(root, "f" + i), "fixture");
  g.run(["add", "."]);
  g.run([
    "-c",
    "user.name=Bench",
    "-c",
    "user.email=bench@example.org",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-m",
    "fixture",
  ]);
  const run = () => {
    const start = performance.now();
    execFileSync(
      resolve(process.platform === "win32" ? "dist/bloop.exe" : "dist/bloop"),
      ["check", "--base", "main"],
      { cwd: root },
    );
    return Math.round(performance.now() - start);
  };
  const first = run(),
    runs = Array.from({ length: 20 }, run).sort((a, b) => a - b);
  console.log({
    platform: platform(),
    cpu: cpus()[0]?.model,
    git: g.run(["--version"]),
    files: 10000,
    firstMs: first,
    p50Ms: runs[9],
    p95Ms: runs[18],
  });
} finally {
  rmSync(root, { recursive: true, force: true });
}
