import { spawn } from "node:child_process";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  mkdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, basename } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { GitService, safe } from "../git/git.service";
import { z } from "zod";

const record = z.object({
  head: z.string(),
  tree: z.string(),
  state: z.enum(["passed", "failed", "incomplete"]),
  at: z.string().datetime(),
  tool: z.string().max(100),
  platform: z.string(),
  exit: z.number().nullable(),
  durationMs: z.number(),
});
export type Evidence = z.infer<typeof record> | { state: "unknown" };
export function resultFile(g: GitService, head: string) {
  const repo = createHash("sha256")
    .update(g.run(["rev-parse", "--absolute-git-dir"]))
    .digest("hex");
  return join(homedir(), ".bloop", "runs", repo, head + ".json");
}
export function evidence(g: GitService, head: string | null): Evidence {
  if (head)
    try {
      const r = record.parse(
        JSON.parse(readFileSync(resultFile(g, head), "utf8")),
      );
      const age = Date.now() - Date.parse(r.at);
      if (
        r.head === head &&
        age >= 0 &&
        age < 86400000 &&
        r.tree === g.run(["rev-parse", head + "^{tree}"])
      )
        return r;
    } catch {}
  return { state: "unknown" };
}
export function describe(r: Evidence) {
  return r.state === "unknown"
    ? "No recent local command recorded for this revision."
    : "Local command " +
        r.state +
        " on " +
        r.head.slice(0, 10) +
        " at " +
        r.at +
        " (clean checkout, self-reported).";
}
export async function verify(
  g: GitService,
  args: string[],
  seconds: number,
  json: boolean,
) {
  const [cmd, ...argv] = args;
  if (!cmd || !Number.isInteger(seconds) || seconds < 1 || seconds > 3600)
    throw Error("Use verify [--timeout 1..3600] -- executable [args...]");
  const head = g.resolve("HEAD"),
    tree = g.run(["rev-parse", head + "^{tree}"]);
  const root = g.run(["rev-parse", "--show-toplevel"]);
  const path = resultFile(g, head),
    dir = mkdtempSync(join(tmpdir(), "bloop-verify-"));
  const work = join(dir, "repo"),
    started = Date.now();
  let exit: number | null = null,
    state: "passed" | "failed" | "incomplete" = "incomplete";
  const persist = () => {
    const value = {
      head,
      tree,
      state,
      at: new Date().toISOString(),
      tool: safe(basename(cmd)).slice(0, 100),
      platform: process.platform + "-" + process.arch,
      exit,
      durationMs: Date.now() - started,
    };
    mkdirSync(join(path, ".."), { recursive: true, mode: 0o700 });
    const tmp = path + "." + randomUUID();
    writeFileSync(tmp, JSON.stringify(value), { flag: "wx", mode: 0o600 });
    renameSync(tmp, path);
    return value;
  };
  try {
    persist();
    const env: NodeJS.ProcessEnv = {
      HOME: dir,
      USERPROFILE: dir,
      TMPDIR: dir,
      TEMP: dir,
      TMP: dir,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_TERMINAL_PROMPT: "0",
      CI: "1",
    };
    for (const key of ["PATH", "SystemRoot", "ComSpec", "PATHEXT", "LANG"])
      if (process.env[key]) env[key] = process.env[key];
    const clean = new GitService(dir, env);
    clean.run([
      "clone",
      "--no-hardlinks",
      "--no-checkout",
      "--no-recurse-submodules",
      "--",
      root,
      work,
    ]);
    const repo = new GitService(work, env);
    repo.run(["checkout", "--detach", head]);
    if (repo.resolve("HEAD") !== head || repo.hasUncommittedChanges())
      throw Error("Could not prepare a clean checkout");
    if (!json)
      console.error(
        "Running " +
          safe(basename(cmd)) +
          " at " +
          head +
          " in a temporary clone. Trusted code only. No sandbox.",
      );
    const child = spawn(cmd, argv, {
      cwd: work,
      env,
      stdio: [
        "ignore",
        json ? "ignore" : "inherit",
        json ? "ignore" : "inherit",
      ],
      detached: process.platform !== "win32",
    });
    let stopped = false;
    const stop = () => {
      stopped = true;
      try {
        if (child.pid && process.platform !== "win32")
          process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch {}
    };
    const timer = setTimeout(stop, seconds * 1000);
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    try {
      exit = await new Promise<number | null>((resolve, reject) => {
        child.once("error", reject);
        child.once("close", (code) => resolve(code));
      });
    } finally {
      clearTimeout(timer);
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
    }
    if (
      !stopped &&
      exit !== null &&
      repo.resolve("HEAD") === head &&
      !repo.run(["status", "--porcelain", "--untracked-files=no"])
    )
      state = exit === 0 ? "passed" : "failed";
    const value = persist();
    console.log(json ? JSON.stringify(value) : describe(value));
    process.exitCode = state === "passed" ? 0 : state === "failed" ? 1 : 2;
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
