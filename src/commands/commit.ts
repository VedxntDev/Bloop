import { GitService, safe } from "../git/git.service";
import { confirm, text, isCancel } from "@clack/prompts";
import { suggest } from "../ai/ai.config";
export async function commitCommand(g: GitService, ai = false) {
  const initial = g.statusRaw();
  const s = g.getStatus();
  if (s.conflicts.length) throw Error("Resolve conflicts first");
  if (!s.staged.length)
    throw Error(
      "Nothing staged. Select changes with git add -p or git add -- <path>.",
    );
  const snapshot = () => g.run(["ls-files", "--stage", "-z"]);
  const before = snapshot();
  console.log("Staged paths:", s.staged.map(safe).join(", "));
  console.log(
    "Also unstaged:",
    s.staged
      .filter((p) => s.unstaged.includes(p))
      .map(safe)
      .join(", ") || "none",
  );
  const title = ai
    ? await suggest(s.staged)
    : (s.staged.every((p) => p.endsWith(".md")) ? "docs" : "chore") +
      ": update " +
      (s.staged.length === 1 ? safe(s.staged[0]!) : s.staged.length + " files");
  if (!title) return;
  const message = await text({
    message: "Edit commit title",
    initialValue: title,
    validate: (v) => (v?.trim() ? undefined : "Enter a title"),
  });
  if (isCancel(message)) return;
  const ok = await confirm({
    message: "Commit staged changes as " + safe(message) + "?",
    initialValue: false,
  });
  if (isCancel(ok) || !ok) return;
  if (before !== snapshot() || initial !== g.statusRaw())
    throw Error("Index or HEAD changed. Review again.");
  console.log(g.commit(message));
}
