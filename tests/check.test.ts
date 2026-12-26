import { test, expect, beforeEach, afterEach } from "bun:test";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { GitService, safe } from "../src/git/git.service";
import { inspect } from "../src/commands/status";
import { markdown } from "../src/commands/pr";
import { changelog } from "../src/commands/changelog";
let root: string, g: GitService;
const write = (path: string, data = "hello") =>
  writeFileSync(join(root, path), data);
const git = (...args: string[]) => g.run(args);
function cli(...args: string[]) {
  return spawnSync(process.execPath, [resolve("index.ts"), ...args], {
    cwd: root,
    encoding: "utf8",
  });
}
function start() {
  write("app");
  git("add", "app");
  git("commit", "-m", "base");
  git("switch", "-c", "feature");
}
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "bloop-"));
  g = new GitService(root);
  git("init", "-b", "main");
  git("config", "user.name", "Tester");
  git("config", "user.email", "tester@example.org");
  git("config", "commit.gpgsign", "false");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
test("unborn status has no invented upstream or test result", () => {
  expect(() => inspect(g)).toThrow("No cached");
  const s = inspect(g, { local: true });
  expect(s.head).toBeNull();
  expect(s.upstream).toBeNull();
  expect(s.validation.state).toBe("unknown");
  expect(() => markdown(s)).toThrow();
});
test("scope, policy, privacy and index integrity", () => {
  start();
  write("app", "committed");
  git("commit", "-am", "fix: abc | def");
  write("app", "index");
  git("add", "app");
  write("app", "work");
  write("private.test.ts");
  const index = () => readFileSync(join(root, ".git/index"));
  const before = index();
  const s = inspect(g, {
    base: "main",
    policy: resolve("examples/policy.json"),
  });
  expect(index().equals(before)).toBe(true);
  expect(s.partial).toEqual(["app"]);
  expect(s.overlap).toEqual(["app"]);
  expect(s.violations.length).toBe(3);
  expect(markdown(s)).not.toContain("private");
  expect(changelog(g, "main..HEAD")).toContain("abc | def");
  const r = cli(
    "check",
    "--base",
    "main",
    "--json",
    "--policy",
    resolve("examples/policy.json"),
  );
  expect(r.status).toBe(1);
  expect(JSON.parse(r.stdout).complete).toBe(true);
});
test("rename, Unicode and binary", () => {
  start();
  const name = process.platform === "win32" ? "λ spaced" : "λ\n spaced ";
  git("mv", "app", name);
  write("binary", "\0abc");
  git("add", "binary");
  const s = inspect(g, { local: true });
  expect(s.renames).toEqual([{ from: "app", to: name }]);
  expect(s.staged).toContain("binary");
  expect(safe(name)).not.toContain("\n");
});
test("detached HEAD and cached upstream", () => {
  start();
  git("branch", "--set-upstream-to", "main");
  git("commit", "--allow-empty", "-m", "next");
  expect(inspect(g, { local: true }).ahead).toBe(1);
  git("switch", "--detach");
  expect(inspect(g, { base: "main" }).currentBranch).toBe("(detached)");
});
test("missing base and invalid policy produce incomplete JSON", () => {
  start();
  write("bad.json", '{"version":1,"run":"anything"}');
  for (const args of [
    ["--base", "missing"],
    ["--policy", "bad.json"],
  ]) {
    const r = cli("check", "--json", ...args);
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout).complete).toBe(false);
  }
});
test("conflict is never clean", () => {
  start();
  write("app", "a");
  git("commit", "-am", "a");
  git("switch", "main");
  write("app", "b");
  git("commit", "-am", "b");
  expect(() => git("merge", "feature")).toThrow();
  expect(inspect(g, { local: true }).conflicts).toEqual(["app"]);
});
test("shallow and linked worktree", () => {
  start();
  const linked = join(root, "linked");
  git("worktree", "add", "--detach", linked);
  expect(inspect(new GitService(linked), { base: "main" }).head).toBe(
    g.resolve("HEAD"),
  );
  write(".git/shallow", g.resolve("HEAD") + "\n");
  expect(() => inspect(g, { base: "main" })).toThrow("Shallow");
});
test("noninteractive commit never stages", () => {
  start();
  write("untracked");
  expect(cli("commit").status).toBe(2);
  expect(inspect(g, { local: true }).staged).toEqual([]);
});
test("site policy blocks untracked credentials by filename", () => {
  start();
  write(".env.local", "fictional");
  write("demo.pem");
  write(
    "policy.json",
    JSON.stringify({
      version: 1,
      rules: {
        blockUntrackedPatterns: [".env.*", "*.pem"],
        requireExplicitBase: true,
      },
    }),
  );
  const s = inspect(g, { base: "main", policy: join(root, "policy.json") });
  expect(s.violations).toContain("Blocked untracked filename");
  expect(s.checks.map((c) => c.path)).toContain("demo.pem");
});
test("ambiguous ref must be qualified", () => {
  start();
  git("tag", "main");
  expect(() => inspect(g, { base: "main" })).toThrow("Ambiguous");
  expect(inspect(g, { base: "refs/heads/main" }).complete).toBe(true);
});
