import { GitService } from "../git/git.service";
import { literal } from "./pr";
export function changelog(g: GitService, range?: string) {
  const [a, b, ...extra] = (
    range ?? g.run(["describe", "--tags", "--abbrev=0"]) + "..HEAD"
  ).split("..");
  if (!a || !b || b.startsWith(".") || extra.length)
    throw Error("Expected start..end");
  const start = g.resolve(a),
    end = g.resolve(b);
  const groups = new Map<string, string[]>();
  for (const subject of g
    .run(["log", "-z", "--format=%s", start + ".." + end, "--"])
    .split("\0")
    .filter(Boolean)) {
    const group = /^\w+(\(.*?\))?!:/.test(subject)
      ? "Breaking changes"
      : /^feat[(:]/.test(subject)
        ? "Features"
        : /^fix[(:]/.test(subject)
          ? "Fixes"
          : "Other";
    groups.set(group, [...(groups.get(group) ?? []), "- " + literal(subject)]);
  }
  return [
    "## " + start.slice(0, 10) + ".." + end.slice(0, 10),
    ...[...groups].map(([k, v]) => "### " + k + "\n\n" + v.join("\n")),
  ].join("\n\n");
}
