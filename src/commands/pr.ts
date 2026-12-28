import { describe } from "./verify";
import type { Snapshot } from "./status";
import { safe } from "../git/git.service";
export function literal(s: string) {
  return (
    "<code>" +
    safe(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll("@", "&#64;")
      .replaceAll("[", "&#91;")
      .replaceAll("]", "&#93;") +
    "</code>"
  );
}
export function markdown(s: Snapshot) {
  if (!s.base)
    throw Error("Specify --base <ref> to generate a committed handoff");
  return [
    "## Review scope",
    "",
    s.mergeBase + " to " + s.head,
    "",
    ...s.committed.map((p) => "- " + literal(p) + " (" + s.stats[p] + ")"),
    ...(s.committed.length ? [] : ["No committed changes."]),
    "",
    "## Validation",
    "",
    describe(s.validation),
  ].join("\n");
}
