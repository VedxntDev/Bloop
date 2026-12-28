import { test, expect, beforeEach, afterEach } from "bun:test";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  mkdirSync,
} from "node:fs";
import { resultFile } from "../src/commands/verify";
import { dirname } from "node:path";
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
afterEach(() => {
  rmSync(dirname(resultFile(g, "test")), { recursive: true, force: true });
  rmSync(root, { recursive: true, force: true });
});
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
test("unavailable tracking does not imply sync", () => {
  start();
  git("config", "branch.feature.remote", "origin");
  git("config", "branch.feature.merge", "refs/heads/feature");
  git("config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
  const s = g.getStatus();
  expect(s.upstreamState).toBe("unavailable");
  expect(s.behind).toBeNull();
  write("rules.json", '{"version":1,"rules":{"rejectBehind":true}}');
  expect(cli("check", "--base", "main", "--policy", "rules.json").status).toBe(
    2,
  );
});
test("rename overlap and test hints survive a scoped display", () => {
  start();
  write("app", "committed");
  git("commit", "-am", "change");
  git("mv", "app", "next");
  write("next", "later");
  for (const p of [
    "test_login.py",
    "service_test.go",
    "FooTest.java",
    "login_spec.rb",
  ])
    write(p);
  const s = inspect(g, { base: "main" });
  expect(s.partial).toEqual(["next"]);
  expect(s.overlap).toEqual(["next"]);
  expect(s.untrackedTests.length).toBe(4);
  expect(
    cli(
      "check",
      "--base",
      "main",
      "--path",
      "elsewhere",
      "--policy",
      resolve("examples/policy.json"),
    ).status,
  ).toBe(1);
});
test("restricted files remain covered across Git scopes", () => {
  start();
  write("dummy.pem");
  const o = { base: "main", policy: resolve("examples/policy.json") };
  expect(inspect(g, o).violations.length).toBe(1);
  git("add", "-f", "dummy.pem");
  expect(inspect(g, o).violations).toContain("Restricted staged path");
  git("commit", "-m", "dummy");
  expect(inspect(g, o).violations).toContain("Restricted committed path");
});
test("JSON aliases and agent errors always emit JSON", () => {
  start();
  for (const args of [
    ["agent"],
    ["check", "--format=json"],
    ["check", "--format", "json"],
  ]) {
    const r = cli(...args, "--base", "missing");
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout).complete).toBe(false);
  }
});
test("verify detects an omitted helper and binds evidence to the revision", () => {
  start();
  write("helper.js", 'console.log("ok")');
  write("run.js", 'require("./helper.js")');
  git("add", "run.js");
  git("commit", "-m", "test");
  expect(spawnSync(process.execPath, ["run.js"], { cwd: root }).status).toBe(0);
  const run = () => cli("verify", "--json", "--", process.execPath, "run.js");
  const first = run();
  expect(first.status).toBe(1);
  expect(JSON.parse(first.stdout).state).toBe("failed");
  expect(g.getStatus().untracked).toEqual(["helper.js"]);
  git("add", "helper.js");
  git("commit", "-m", "include helper");
  expect(inspect(g, { base: "main" }).validation.state).toBe("unknown");
  expect(run().status).toBe(0);
  expect(markdown(inspect(g, { base: "main" }))).toContain(
    "Local command passed",
  );
  git("commit", "--allow-empty", "-m", "new");
  expect(inspect(g, { base: "main" }).validation.state).toBe("unknown");
});
test("hook install and removal preserve other hooks", () => {
  start();
  const h = join(root, ".git/hooks/pre-push");
  expect(cli("init", "--hook", "--yes").status).toBe(0);
  expect(cli("init", "--hook", "--remove", "--yes").status).toBe(0);
  writeFileSync(h, "existing");
  expect(cli("init", "--hook", "--yes").status).toBe(2);
  expect(cli("init", "--hook", "--remove", "--yes").status).toBe(2);
  expect(readFileSync(h, "utf8")).toBe("existing");
});
test("verify timeout cannot leave a successful result", () => {
  start();
  expect(
    cli(
      "verify",
      "--timeout",
      "1",
      "--json",
      "--",
      process.execPath,
      "-e",
      "setTimeout(()=>{},9000)",
    ).status,
  ).toBe(2);
  expect(inspect(g, { base: "main" }).validation.state).toBe("incomplete");
});
test("terminal previews binary changes and markdown respects literal paths", () => {
  start();
  write("a [b]", "\0bin");
  git("add", "a [b]");
  git("commit", "-m", "binary");
  const s = inspect(g, { base: "main" });
  expect(s.stats["a [b]"]).toBe("binary");
  expect(markdown(s)).toContain("&#91;b&#93;");
});
test("inspection ignores external diff helpers and repo hooks", () => {
  start();
  write("app", "changed");
  git("commit", "-am", "change");
  git("config", "diff.external", "exit 99");
  git("config", "core.fsmonitor", "exit 99");
  expect(inspect(g, { base: "main" }).committed).toEqual(["app"]);
});
test("index changes during collection are retried and eventually fail closed", () => {
  start();
  const raw = g.statusRaw.bind(g);
  let n = 0;
  g.statusRaw = () => {
    write("app", String(++n));
    git("add", "app");
    return raw();
  };
  expect(() => inspect(g, { base: "main" })).toThrow(
    "changed during inspection",
  );
  expect(n).toBe(4);
});
if (process.platform === "linux")
  test("invalid UTF-8 paths fail closed", () => {
    start();
    writeFileSync(
      Buffer.concat([Buffer.from(root + "/"), Buffer.from([255])]),
      "data",
    );
    const r = cli("status", "--json");
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout).complete).toBe(false);
  });
