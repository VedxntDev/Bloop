import { execSync, spawnSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs";

export interface GitStatusInfo {
  isRepo: boolean;
  currentBranch: string;
  staged: string[];
  unstaged: string[];
  untracked: string[];
  ahead: number;
  behind: number;
}

export interface CommitInfo {
  hash: string;
  author: string;
  date: string;
  message: string;
}

export class GitService {
  constructor(private readonly cwd: string = process.cwd()) {}

  private run(args: string[], throwOnError = true): string {
    const res = spawnSync("git", args, {
      cwd: this.cwd,
      encoding: "utf8",
      env: { ...process.env, LANG: "C" },
    });

    if (res.status !== 0) {
      if (throwOnError) {
        throw new Error(res.stderr || `Git command failed: git ${args.join(" ")}`);
      }
      return "";
    }

    return res.stdout.trimEnd();
  }

  isRepository(): boolean {
    try {
      const res = this.run(["rev-parse", "--is-inside-work-tree"], false);
      return res === "true";
    } catch {
      return false;
    }
  }

  getCurrentBranch(): string {
    try {
      return this.run(["branch", "--show-current"]) || "HEAD (detached)";
    } catch {
      return "unknown";
    }
  }

  getStatus(): GitStatusInfo {
    if (!this.isRepository()) {
      return {
        isRepo: false,
        currentBranch: "",
        staged: [],
        unstaged: [],
        untracked: [],
        ahead: 0,
        behind: 0,
      };
    }

    const branch = this.getCurrentBranch();

    // Check ahead/behind if there's an upstream
    let ahead = 0;
    let behind = 0;
    try {
      const abRes = this.run(["rev-list", "--left-right", "--count", "HEAD...@{u}"], false);
      if (abRes) {
        const parts = abRes.split(/\s+/);
        if (parts.length === 2) {
          ahead = parseInt(parts[0] || "0", 10);
          behind = parseInt(parts[1] || "0", 10);
        }
      }
    } catch {
      // No upstream branch or no commits yet
    }

    // Parse git status --porcelain
    const statusOutput = this.run(["status", "--porcelain"]);
    const staged: string[] = [];
    const unstaged: string[] = [];
    const untracked: string[] = [];

    if (statusOutput) {
      const lines = statusOutput.split("\n");
      for (const line of lines) {
        if (line.length < 4) continue;
        const x = line[0];
        const y = line[1];
        const file = line.slice(3).trim();

        // Staged status (X column)
        if (x && x !== " " && x !== "?") {
          staged.push(file);
        }
        // Unstaged status (Y column)
        if (y && y !== " " && y !== "?") {
          unstaged.push(file);
        }
        // Untracked status (??)
        if (x === "?" && y === "?") {
          untracked.push(file);
        }
      }
    }

    return {
      isRepo: true,
      currentBranch: branch,
      staged,
      unstaged,
      untracked,
      ahead,
      behind,
    };
  }

  getStagedDiff(): string {
    return this.run(["diff", "--cached"]);
  }

  getUnstagedDiff(): string {
    return this.run(["diff"]);
  }

  getDiffBetween(base: string, target: string): string {
    // Standard three-dot diff shows changes in target since it diverged from base
    return this.run(["diff", `${base}...${target}`]);
  }

  getCommitsBetween(base: string, target: string): CommitInfo[] {
    const format = "%h|%an|%ar|%s";
    const logOutput = this.run(["log", `${base}..${target}`, `--pretty=format:${format}`], false);
    
    if (!logOutput) return [];

    return logOutput.split("\n").map((line) => {
      const [hash = "", author = "", date = "", message = ""] = line.split("|");
      return { hash, author, date, message };
    });
  }

  getBranches(): string[] {
    const output = this.run(["branch", "--format=%(refname:short)"]);
    return output ? output.split("\n").map((b) => b.trim()) : [];
  }

  createBranch(name: string): string {
    return this.run(["checkout", "-b", name]);
  }

  switchBranch(name: string): string {
    return this.run(["checkout", name]);
  }

  deleteBranch(name: string, force = false): string {
    const flag = force ? "-D" : "-d";
    return this.run(["branch", flag, name]);
  }

  commit(message: string): string {
    return this.run(["commit", "-m", message]);
  }

  hasUncommittedChanges(): boolean {
    const status = this.getStatus();
    return status.staged.length > 0 || status.unstaged.length > 0;
  }
}
