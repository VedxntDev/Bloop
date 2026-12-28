import { GitService, safe } from "../git/git.service";
import {
  readFileSync,
  writeFileSync,
  unlinkSync,
  existsSync,
  mkdirSync,
} from "node:fs";
import { resolve, dirname } from "node:path";
import { confirm, isCancel } from "@clack/prompts";
export function doctor(g: GitService) {
  const lines = [
    "Bloop executable: " + safe(process.execPath),
    g.run(["--version"]),
  ];
  const found = Bun.which("bloop");
  lines.push(
    found
      ? "PATH bloop: " +
          safe(found) +
          " (check shell aliases with type -a bloop)"
      : "No global bloop. Use the absolute binary path.",
  );
  if (!g.isRepository()) {
    console.log(lines.join("\n"), "\nOpen a Git worktree first.");
    process.exitCode = 2;
    return;
  }
  const s = g.getStatus();
  lines.push(
    "Root: " + safe(g.run(["rev-parse", "--show-toplevel"])),
    "Branch: " + safe(s.currentBranch),
    "Tracking: " +
      s.upstreamState +
      (s.upstreamState === "measured" ? "" : " (inspect git branch -vv)"),
  );
  lines.push(
    "Base: " +
      (safe(g.run(["symbolic-ref", "-q", "refs/remotes/origin/HEAD"], true)) ||
        "supply --base <ref>"),
  );
  if (g.run(["rev-parse", "--is-shallow-repository"]) === "true")
    lines.push("Shallow history. Obtain full history before comparing.");
  console.log(lines.join("\n"));
}
const hook = `#!/bin/sh
# Bloop advisory v1
while read -r local_ref local_oid remote_ref remote_oid; do
 case "$local_oid" in *[!0]*) ;; *) continue;; esac
 case "$remote_oid" in
 *[!0]*) git diff --no-ext-diff --no-textconv --stat "$remote_oid" "$local_oid" -- >&2 || echo "Bloop: comparison unavailable" >&2 ;;
 *) echo "Bloop: new remote ref $remote_ref at $local_oid" >&2 ;;
 esac
 if [ "$local_oid" = "$(git rev-parse HEAD)" ]; then
  bloop status >&2 </dev/null || echo "Bloop: inspect local status manually" >&2
 fi
done
exit 0
`;
export async function hookCommand(
  g: GitService,
  remove: boolean,
  yes: boolean,
) {
  if (!g.isRepository() || g.run(["config", "--get", "core.hooksPath"], true))
    throw Error("Requires a worktree using default Git hooks");
  const path = resolve(
    g.cwd,
    g.run(["rev-parse", "--git-path", "hooks/pre-push"]),
  );
  if (!remove && existsSync(path)) throw Error("Existing hook preserved");
  if (remove && readFileSync(path, "utf8") !== hook)
    throw Error("Hook is not managed by Bloop");
  console.log((remove ? "Remove " : "Install ") + safe(path) + "\n" + hook);
  if (!yes) {
    if (!process.stdin.isTTY)
      throw Error("Preview only. Supply --yes for explicit approval.");
    const ok = await confirm({
      message: "Apply hook change?",
      initialValue: false,
    });
    if (isCancel(ok) || !ok) return;
  }
  if (remove) {
    if (readFileSync(path, "utf8") !== hook) throw Error("Hook changed");
    unlinkSync(path);
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, hook, { mode: 0o755, flag: "wx" });
  }
}
