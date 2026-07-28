import { expect, test, describe, beforeAll, afterAll } from "bun:test";
import { GitService } from "../src/git/git.service.ts";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const SANDBOX_DIR = path.resolve(import.meta.dir, "sandbox");

describe("GitService tests", () => {
  let git: GitService;

  beforeAll(() => {
    // 1. Set up clean sandbox directory
    if (fs.existsSync(SANDBOX_DIR)) {
      fs.rmSync(SANDBOX_DIR, { recursive: true, force: true });
    }
    fs.mkdirSync(SANDBOX_DIR, { recursive: true });

    // 2. Initialize temporary git repository
    execSync("git init -b main", { cwd: SANDBOX_DIR });
    // Configure mock username/email locally for commits
    execSync("git config user.name 'Bloop Tester'", { cwd: SANDBOX_DIR });
    execSync("git config user.email 'bloop@test.com'", { cwd: SANDBOX_DIR });

    git = new GitService(SANDBOX_DIR);
  });

  afterAll(() => {
    // Clean up sandbox
    if (fs.existsSync(SANDBOX_DIR)) {
      fs.rmSync(SANDBOX_DIR, { recursive: true, force: true });
    }
  });

  test("isRepository should return true for initialized repo", () => {
    expect(git.isRepository()).toBe(true);
  });

  test("getCurrentBranch should return main", () => {
    expect(git.getCurrentBranch()).toBe("main");
  });

  test("getStatus should identify untracked files", () => {
    const filePath = path.join(SANDBOX_DIR, "test-file.txt");
    fs.writeFileSync(filePath, "Hello Bloop", "utf8");

    const status = git.getStatus();
    expect(status.untracked).toContain("test-file.txt");
    expect(status.staged.length).toBe(0);
    expect(status.unstaged.length).toBe(0);
  });

  test("staging changes should move them from untracked to staged", () => {
    execSync("git add test-file.txt", { cwd: SANDBOX_DIR });

    const status = git.getStatus();
    expect(status.staged).toContain("test-file.txt");
    expect(status.untracked.length).toBe(0);
    expect(status.unstaged.length).toBe(0);
  });

  test("getStagedDiff should return diff content", () => {
    const diff = git.getStagedDiff();
    expect(diff).toContain("Hello Bloop");
  });

  test("committing staged changes should work", () => {
    git.commit("Initial commit");
    const status = git.getStatus();
    expect(status.staged.length).toBe(0);
    expect(status.untracked.length).toBe(0);
    expect(status.unstaged.length).toBe(0);
  });

  test("modifying committed files should register as unstaged change", () => {
    const filePath = path.join(SANDBOX_DIR, "test-file.txt");
    fs.writeFileSync(filePath, "Hello Bloop modified", "utf8");

    const status = git.getStatus();
    expect(status.unstaged).toContain("test-file.txt");
  });

  test("getUnstagedDiff should return diff content", () => {
    const diff = git.getUnstagedDiff();
    expect(diff).toContain("modified");
  });

  test("creating branches and switching branches should work", () => {
    git.createBranch("feature-1");
    expect(git.getCurrentBranch()).toBe("feature-1");

    git.switchBranch("main");
    expect(git.getCurrentBranch()).toBe("main");
  });

  test("getBranches should return all branches", () => {
    const branches = git.getBranches();
    expect(branches).toContain("main");
    expect(branches).toContain("feature-1");
  });

  test("deleting a branch should remove it", () => {
    git.deleteBranch("feature-1");
    const branches = git.getBranches();
    expect(branches).not.toContain("feature-1");
  });
});
