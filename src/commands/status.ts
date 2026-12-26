import { GitService, parseStatus, safe } from "../git/git.service";
import { readFileSync } from "node:fs";
import { matchesGlob } from "node:path";
import { z } from "zod";
const policy = z
  .object({
    version: z.literal(1),
    rules: z
      .object({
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
        "--name-only",
        "-z",
        mergeBase,
        s.head,
        "--",
      ])
      .split("\0")
      .filter(Boolean);
  }
  if (raw !== g.statusRaw() || (ref && g.resolve(ref) !== base)) {
    if (retry) return inspect(g, o, false) as Snapshot;
    throw Error("Repository changed during inspection. Retry.");
  }
  const staged = new Set(s.staged),
    partial = s.unstaged.filter((p) => staged.has(p));
  const violations: string[] = [];
  const overlap = committed.filter((path) => staged.has(path));
  const untrackedTests = s.untracked.filter((path) =>
    /(^|\/)(__tests__|tests?)\/|\.(test|spec)\./.test(path),
  );
  const blocked = s.untracked.filter((p) =>
    rules.blockUntrackedPatterns?.some((pattern) =>
      matchesGlob(p.split("/").pop()!, pattern),
    ),
  );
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
  if (rules.rejectBehind && s.behind) violations.push("Behind cached upstream");
  if (
    (rules.failOnPartialStaging ||
      rules.rejectOverlap ||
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
    ...s,
    checks,
    base,
    mergeBase,
    committed,
    overlap,
    untrackedTests,
    partial,
    violations,
    validation: { state: "unknown" },
    complete: true,
  };
}
export type Snapshot = ReturnType<typeof parseStatus> & {
  schema: number;
  checks: { id: string; level: string; path: string }[];
  base: string | null;
  mergeBase: string | null;
  committed: string[];
  overlap: string[];
  untrackedTests: string[];
  partial: string[];
  violations: string[];
  validation: { state: string };
  complete: boolean;
};
export function terminal(s: Snapshot, explain = false) {
  const out = [
    "Bloop / " +
      safe(s.currentBranch) +
      "  " +
      (s.head?.slice(0, 10) ?? "unborn"),
    s.upstream
      ? "Cached " +
        safe(s.upstream) +
        "  " +
        s.ahead +
        " ahead, " +
        s.behind +
        " behind"
      : "Upstream unknown",
  ];
  function group(label: string, paths: string[]) {
    out.push(
      label + " (" + paths.length + ")",
      ...paths.slice(0, 20).map((p) => "  " + safe(p)),
    );
    if (paths.length > 20) out.push("  ... use --json for all paths");
  }
  if (s.base)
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
  out.push(
    "Tests unknown. No test result recorded.",
    ...s.violations.map((v) => "Blocked: " + v),
  );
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
