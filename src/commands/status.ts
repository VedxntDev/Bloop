import { GitService, parseStatus, safe } from "../git/git.service";
import { readFileSync } from "node:fs";
import { matchesGlob } from "node:path";
import { z } from "zod";
import { describe, evidence, type Evidence } from "./verify";
import { createHash } from "node:crypto";
const patterns = z.array(z.string().min(1).max(128)).max(50).optional();
const policy = z
  .object({
    version: z.literal(1),
    rules: z
      .object({
        blockStagedPatterns: patterns,
        blockCommittedPatterns: patterns,
        allowPaths: patterns,
        testPatterns: patterns,
        failOnPartialStaging: z.boolean().optional(),
        warnOnUntrackedTests: z.boolean().optional(),
        blockUntrackedPatterns: z
          .array(z.string().min(1).max(128))
          .max(50)
          .optional(),
        requireExplicitBase: z.boolean().optional(),
        rejectPartial: z.boolean().optional(),
        rejectOverlap: z.boolean().optional(),
        rejectUntrackedTests: z.boolean().optional(),
        requireClean: z.boolean().optional(),
        maxFiles: z.number().int().nonnegative().optional(),
        requireBase: z.boolean().optional(),
        rejectBehind: z.boolean().optional(),
        blockedPrefixes: z.array(z.string().min(1)).optional(),
      })
      .strict(),
  })
  .strict();
export type Options = {
  base?: string;
  policy?: string;
  json?: boolean;
  format?: string;
  explain?: boolean;
  local?: boolean;
  verbose?: boolean;
  path?: string;
};
export function inspect(
  g: GitService,
  o: Options = {},
  retry = true,
): Snapshot {
  const rules = policy.parse(
    o.policy
      ? JSON.parse(readFileSync(o.policy, "utf8"))
      : { version: 1, rules: {} },
  ).rules;
  const raw = g.statusRaw(),
    s = parseStatus(raw);
  const ref = o.local
    ? undefined
    : (o.base ??
      (g.run(["symbolic-ref", "-q", "refs/remotes/origin/HEAD"], true) ||
        undefined));
  let base: string | null = null,
    mergeBase: string | null = null,
    committed: string[] = [];
  const stats: Record<string, string> = Object.create(null);
  if (!ref && !o.local)
    throw Error(
      "No cached origin/HEAD. Use --base <ref> or bloop status for local scope.",
    );
  if (ref) {
    if (!s.head)
      throw Error("No commits yet. Run bloop status for local scope.");
    base = g.resolve(ref);
    if (g.run(["rev-parse", "--is-shallow-repository"]) === "true")
      throw Error("Shallow checkout. Supply full history before comparing.");
    mergeBase = g.run(["merge-base", "--all", base, s.head], true);
    if (!mergeBase || mergeBase.includes("\n"))
      throw Error("No unique merge base. Check the comparison history.");
    committed = g
      .run([
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-renames",
        "--ignore-submodules=none",
        "--numstat",
        "-z",
        mergeBase,
        s.head,
        "--",
      ])
      .split("\0")
      .filter(Boolean)
      .map((row) => {
        const [added, removed, ...parts] = row.split("\t");
        const path = parts.join("\t");
        stats[path] = added === "-" ? "binary" : "+" + added + " / -" + removed;
        return path;
      });
  }
  if (raw !== g.statusRaw() || (ref && g.resolve(ref) !== base)) {
    if (retry) return inspect(g, o, false) as Snapshot;
    throw Error("Repository changed during inspection. Retry.");
  }
  const staged = new Set(s.staged),
    partial = s.unstaged.filter((p) => staged.has(p));
  const violations: string[] = [];
  const original = new Set(committed);
  const renamed = new Set(
    s.renames.filter((r) => original.has(r.from)).map((r) => r.to),
  );
  const overlap = s.staged.filter(
    (path) => original.has(path) || renamed.has(path),
  );
  const matches = (p: string, list?: string[]) =>
    list?.some((pattern) => matchesGlob(p.split("/").pop()!, pattern));
  const restricted = (paths: string[], patterns?: string[]) =>
    paths.filter((p) => !rules.allowPaths?.includes(p) && matches(p, patterns));
  const stagedBlocked = restricted(s.staged, rules.blockStagedPatterns),
    committedBlocked = restricted(committed, rules.blockCommittedPatterns);
  if (stagedBlocked.length) violations.push("Restricted staged path");
  if (committedBlocked.length) violations.push("Restricted committed path");
  const untrackedTests = s.untracked.filter(
    (path) =>
      /(^|\/)(__tests__|tests?)\/|\.(test|spec)\./.test(path) ||
      /(^|\/)test_[^/]+\.py$|_test\.(go|py|rb)$|_spec\.rb$|Test\.(java|kt)$/.test(
        path,
      ) ||
      matches(path, rules.testPatterns),
  );
  const blocked = restricted(s.untracked, rules.blockUntrackedPatterns);
  if (blocked.length) violations.push("Blocked untracked filename");
  if (rules.requireExplicitBase && !o.base)
    violations.push("Explicit base required");
  if (rules.failOnPartialStaging && (partial.length || overlap.length))
    violations.push("Changes split across Git scopes");
  if (rules.rejectPartial && partial.length)
    violations.push("Partially staged paths");
  if (rules.rejectOverlap && overlap.length)
    violations.push("Staged changes overlap committed paths");
  if (rules.rejectUntrackedTests && untrackedTests.length)
    violations.push("Untracked tests");
  if (s.conflicts.length) violations.push("Resolve merge conflicts");
  if (
    rules.requireClean &&
    s.staged.length + s.unstaged.length + s.untracked.length
  )
    violations.push("Clean working tree required");
  if (rules.requireBase && !base) violations.push("Comparison base required");
  if (rules.rejectBehind && s.behind === null)
    throw Error("Upstream comparison unavailable. Check git branch -vv.");
  if (rules.rejectBehind && s.behind) violations.push("Behind cached upstream");
  if (
    (rules.failOnPartialStaging ||
      rules.rejectOverlap ||
      rules.blockCommittedPatterns ||
      rules.maxFiles !== undefined ||
      rules.blockedPrefixes) &&
    !base
  )
    throw Error("This policy requires --base");
  if (rules.maxFiles !== undefined && committed.length > rules.maxFiles)
    violations.push("Changed file limit exceeded");
  if (
    committed.some((p) =>
      rules.blockedPrefixes?.some((prefix) => p.startsWith(prefix)),
    )
  )
    violations.push("Restricted path changed");
  const checks = [
    ...stagedBlocked.map((path) => ({
      id: "policy.staged",
      level: "error",
      path,
    })),
    ...committedBlocked.map((path) => ({
      id: "policy.committed",
      level: "error",
      path,
    })),
    ...overlap.map((path) => ({ id: "scope.overlap", level: "notice", path })),
    ...partial.map((path) => ({ id: "scope.partial", level: "notice", path })),
    ...untrackedTests.map((path) => ({
      id: "scope.untracked-test",
      level: rules.warnOnUntrackedTests ? "warning" : "notice",
      path,
    })),
    ...blocked.map((path) => ({
      id: "policy.blocked-untracked",
      level: "error",
      path,
    })),
  ];
  return {
    schema: 1,
    stats,
    ...s,
    checks,
    base,
    mergeBase,
    committed,
    overlap,
    untrackedTests,
    partial,
    violations,
    validation: evidence(g, s.head),
    policyId: o.policy
      ? createHash("sha256").update(JSON.stringify(rules)).digest("hex")
      : null,
    complete: true,
  };
}
export type Snapshot = ReturnType<typeof parseStatus> & {
  schema: number;
  stats: Record<string, string>;
  checks: { id: string; level: string; path: string }[];
  base: string | null;
  mergeBase: string | null;
  committed: string[];
  overlap: string[];
  untrackedTests: string[];
  partial: string[];
  violations: string[];
  validation: Evidence;
  policyId: string | null;
  complete: boolean;
};
export function nextAction(s: Snapshot) {
  if (s.conflicts.length) return "Resolve conflicts with git status";
  if (s.violations.length) return "Review policy failures before sharing";
  if (s.partial.length || s.overlap.length)
    return "Compare git diff --cached and git diff";
  if (s.untrackedTests.length)
    return "Review possible missing tests with git status -uall";
  if (s.unstaged.length) return "Inspect edits with git diff";
  if (s.staged.length) return "Review the next commit with git diff --cached";
  if (s.untracked.length) return "Review untracked paths with git status -uall";
  if (!s.base) return "Compare with bloop check --base <ref>";
  if (s.upstreamState !== "measured")
    return "Inspect tracking with git branch -vv";
  return "Review committed scope with bloop pr " + s.base.slice(0, 12);
}
export function terminal(s: Snapshot, explain = false, o: Options = {}) {
  const out = [
    "Bloop / " +
      safe(s.currentBranch) +
      "  " +
      (s.head?.slice(0, 10) ?? "unborn"),
    s.upstreamState === "unavailable"
      ? "Cached upstream unavailable"
      : s.upstream
        ? "Cached " +
          safe(s.upstream) +
          "  " +
          s.ahead +
          " ahead, " +
          s.behind +
          " behind"
        : "Upstream unknown",
  ];
  out.push(
    "Next: " + nextAction(s),
    describe(s.validation),
    ...s.violations.map((v) => "Blocked: " + v),
  );
  if (o.path)
    out.push("Display prefix: " + safe(o.path) + " (policy covers all paths)");
  function group(label: string, paths: string[]) {
    const rows = o.path ? paths.filter((p) => p.startsWith(o.path!)) : paths;
    if (!rows.length && !o.verbose) return;
    const max = o.verbose ? Infinity : 3;
    out.push(
      label + " (" + rows.length + ")",
      ...rows.slice(0, max).map((p) => "  " + safe(p)),
    );
    if (rows.length > max) out.push("  ... use --verbose for all paths");
  }
  group(
    "Restricted paths",
    s.checks.filter((c) => c.level === "error").map((c) => c.path),
  );
  if (s.base && !s.committed.length)
    out.push("No committed changes since merge base");
  else if (s.base)
    group("Committed since " + s.mergeBase!.slice(0, 10), s.committed);
  else out.push("Local scope only. Use check --base <ref> for PR scope.");
  group("Staged", s.staged);
  group("Unstaged", s.unstaged);
  group("Untracked", s.untracked);
  if (s.overlap.length) group("Committed and staged again", s.overlap);
  if (s.untrackedTests.length)
    group("Possible untracked tests", s.untrackedTests);
  if (s.partial.length) group("Partially staged", s.partial);
  if (s.conflicts.length) group("Conflicts", s.conflicts);
  if (explain)
    out.push(
      "git status --porcelain=v2 --branch shows the cached upstream and file state.",
      "git diff --cached shows the next commit. git diff shows remaining edits.",
      "git status -uall includes untracked files. Cached refs may be stale.",
      ...(s.base
        ? [
            "git diff " +
              s.mergeBase +
              " " +
              s.head +
              " shows the committed patch.",
          ]
        : []),
    );
  return out.join("\n");
}
