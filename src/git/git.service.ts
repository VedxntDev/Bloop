import { spawnSync } from "node:child_process";

export function safe(s: string) {
  return JSON.stringify(s)
    .slice(1, -1)
    .replace(
      /[\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,
      (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
    );
}
export function parseStatus(raw: string) {
  const staged: string[] = [],
    unstaged: string[] = [],
    untracked: string[] = [],
    conflicts: string[] = [],
    renames: { from: string; to: string }[] = [];
  const records = raw.split("\0");
  let branch = "",
    head: string | null = null,
    upstream: string | null = null,
    ahead: number | null = null,
    behind: number | null = null;
  for (let i = 0; i < records.length; i++) {
    const row = records[i]!;
    if (!row) continue;
    if (row.startsWith("# branch.oid ")) {
      head = row.slice(13) === "(initial)" ? null : row.slice(13);
      continue;
    }
    if (row.startsWith("# branch.head ")) {
      branch = row.slice(14);
      continue;
    }
    if (row.startsWith("# branch.upstream ")) {
      upstream = row.slice(18);
      continue;
    }
    if (row.startsWith("# branch.ab ")) {
      const parts = row.split(" ");
      ahead = Number(parts[2]);
      behind = Math.abs(Number(parts[3]));
      continue;
    }
    if (row.startsWith("# ")) continue;
    if (row.startsWith("? ")) {
      untracked.push(row.slice(2));
      continue;
    }
    const count = ({ "1": 8, "2": 9, u: 10 } as Record<string, number>)[
      row[0]!
    ];
    if (!count) throw Error("Unknown Git status record");
    const path = row.split(" ").slice(count).join(" ");
    if (!path) throw Error("Invalid Git path");
    if (row[0] === "2") renames.push({ from: records[++i]!, to: path });
    if (row[0] === "u") {
      conflicts.push(path);
      continue;
    }
    if (row[2] !== ".") staged.push(path);
    if (row[3] !== ".") unstaged.push(path);
  }
  return {
    isRepo: true,
    currentBranch: branch,
    head,
    upstream,
    upstreamState: !upstream
      ? "absent"
      : ahead === null
        ? "unavailable"
        : "measured",
    ahead,
    behind,
    staged,
    unstaged,
    untracked,
    conflicts,
    renames,
  };
}

export class GitService {
  constructor(
    readonly cwd = process.cwd(),
    private env: NodeJS.ProcessEnv = process.env,
  ) {}
  run(args: string[], optional = false) {
    const result = spawnSync(
      "git",
      ["--no-optional-locks", "-c", "core.fsmonitor=false", ...args],
      {
        cwd: this.cwd,
        env: {
          ...this.env,
          LC_ALL: "C",
          GIT_NO_LAZY_FETCH: "1",
          GIT_TERMINAL_PROMPT: "0",
        },
        maxBuffer: 32 * 1024 * 1024,
        timeout: 30000,
      },
    );
    if (result.error) throw result.error;
    if (
      args[0] === "rev-parse" &&
      result.stderr.toString().includes("ambiguous")
    )
      throw Error("Ambiguous ref. Use a fully qualified branch or tag.");
    if (result.status !== 0) {
      if (optional && result.status === 1) return "";
      throw Error(result.stderr?.toString().trim() || "Git operation failed");
    }
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
      .decode(result.stdout)
      .replace(/\n$/, "");
  }
  isRepository() {
    try {
      return this.run(["rev-parse", "--is-inside-work-tree"]) === "true";
    } catch {
      return false;
    }
  }
  getCurrentBranch() {
    return this.run(["branch", "--show-current"]) || "(detached)";
  }
  statusRaw() {
    return this.run([
      "status",
      "--porcelain=v2",
      "-z",
      "--branch",
      "--untracked-files=all",
      "--ignore-submodules=none",
    ]);
  }
  getStatus() {
    return parseStatus(this.statusRaw());
  }
  resolve(ref: string) {
    return this.run([
      "rev-parse",
      "--verify",
      "--end-of-options",
      ref + "^{commit}",
    ]);
  }
  getStagedDiff() {
    return this.run(["diff", "--cached", "--no-ext-diff", "--no-textconv"]);
  }
  getUnstagedDiff() {
    return this.run(["diff", "--no-ext-diff", "--no-textconv"]);
  }
  getBranches() {
    return this.run(["branch", "--format=%(refname:short)"])
      .split("\n")
      .filter(Boolean);
  }
  createBranch(name: string) {
    return this.run(["switch", "-c", name]);
  }
  switchBranch(name: string) {
    return this.run(["switch", "--", name]);
  }
  deleteBranch(name: string, force = false) {
    return this.run(["branch", force ? "-D" : "-d", "--", name]);
  }
  commit(message: string) {
    return this.run(["commit", "-m", message]);
  }
  hasUncommittedChanges() {
    const s = this.getStatus();
    return !!(
      s.staged.length +
      s.unstaged.length +
      s.untracked.length +
      s.conflicts.length
    );
  }
}
