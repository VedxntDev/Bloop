#!/usr/bin/env bun
import { Command } from "commander";
import { select, isCancel } from "@clack/prompts";
import { GitService, safe } from "./src/git/git.service";
import { inspect, terminal, type Options } from "./src/commands/status";
import { markdown } from "./src/commands/pr";
import { changelog } from "./src/commands/changelog";
import { branchCommand } from "./src/commands/branch";
import { commitCommand } from "./src/commands/commit";
import { save } from "./src/commands/export";
import { verify } from "./src/commands/verify";
import { doctor, hookCommand } from "./src/commands/tools";
import { nextAction } from "./src/commands/status";
import pkg from "./package.json";
const g = new GitService();
function check(o: Options = {}) {
  if (o.json && o.format) throw Error("Select one output format");
  if (o.format && !["terminal", "json", "md"].includes(o.format))
    throw Error("Expected terminal, json or md");
  const s = inspect(g, o);
  console.log(
    o.json || o.format === "json"
      ? JSON.stringify({ ...s, next: nextAction(s) })
      : o.format === "md"
        ? markdown(s)
        : terminal(s, o.explain, o),
  );
  if (s.violations.length) process.exitCode = 1;
}
function interactive() {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw Error("Interactive terminal required");
}
const cli = new Command()
  .name("bloop")
  .version(pkg.version)
  .description("Inspect Git changes before review")
  .exitOverride();
cli
  .command("check", { isDefault: true })
  .description("Compare local and committed changes")
  .option("--base <ref>")
  .option("--json")
  .option("--format <format>")
  .option("--policy <file>")
  .option("--verbose")
  .option("--path <prefix>", "Filter terminal paths only")
  .option("--explain")
  .action(check);
cli
  .command("status")
  .option("--json")
  .option("--verbose")
  .option("--path <prefix>", "Filter terminal paths only")
  .option("--explain")
  .action((o) => check({ ...o, local: true }));
cli
  .command("pr [base]")
  .option("--base <ref>")
  .option("--save")
  .action(async (base, o) => {
    const s = inspect(g, { base: o.base ?? base });
    let output = markdown(s);
    for (const path of [
      ".github/pull_request_template.md",
      ".github/PULL_REQUEST_TEMPLATE.md",
      "PULL_REQUEST_TEMPLATE.md",
      "docs/pull_request_template.md",
    ]) {
      if (g.run(["ls-tree", s.head!, "--", path]).startsWith("100644 blob")) {
        output +=
          "\n\n" +
          g
            .run(["show", s.head + ":" + path])
            .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "");
        break;
      }
    }
    console.log(output);
    if (s.violations.length) process.exitCode = 1;
    if (o.save) await save("PR_DESCRIPTION.md", output);
  });
cli
  .command("commit")
  .option("--ai", "Preview an optional OpenRouter request")
  .action(async (o) => {
    interactive();
    await commitCommand(g, o.ai);
  });
cli
  .command("doctor")
  .description("Diagnose Git, executable and tracking")
  .action(() => doctor(g));
cli
  .command("verify [args...]")
  .description("Run a trusted command in a temporary HEAD clone after --")
  .option("--json")
  .option("--timeout <seconds>", "Maximum runtime", "300")
  .action(async (args, o) => {
    if (!process.argv.includes("--"))
      throw Error("Specify a trusted command after --");
    await verify(g, args, Number(o.timeout), o.json);
  });
cli
  .command("agent")
  .description("Machine-readable PR preflight")
  .option("--base <ref>")
  .option("--policy <file>")
  .action((o) => check({ ...o, json: true }));
cli
  .command("init")
  .requiredOption("--hook")
  .option("--remove")
  .option("--yes")
  .description("Preview an advisory pre-push hook")
  .action((o) => hookCommand(g, o.remove, o.yes));
cli
  .command("diff")
  .description("Inspect local edits")
  .option("--staged")
  .action((o) => {
    console.log(
      (o.staged ? g.getStagedDiff() : g.getUnstagedDiff())
        .split("\n")
        .map((line: string) => safe(line))
        .join("\n"),
    );
  });
cli.command("branch").action(async () => {
  interactive();
  await branchCommand();
});
cli
  .command("changelog [range]")
  .option("--save")
  .action(async (range, o) => {
    const output = changelog(g, range);
    console.log(output);
    if (o.save) await save("CHANGELOG.md", output);
  });
cli
  .command("menu")
  .aliases(["hi", "hello"])
  .action(async () => {
    interactive();
    const value = await select({
      message: "Bloop",
      options: [
        "check",
        "status",
        "doctor",
        "diff",
        "commit",
        "branch",
        "pr",
        "changelog",
      ].map((value) => ({ value, label: value })),
    });
    if (!isCancel(value)) await cli.parseAsync([value], { from: "user" });
  });
try {
  if (
    process.argv.length === 2 &&
    !g.run(["symbolic-ref", "-q", "refs/remotes/origin/HEAD"], true)
  )
    check({ local: true });
  else await cli.parseAsync();
} catch (e: any) {
  if (e.exitCode !== 0) {
    process.exitCode = 2;
    const error = safe(e.message ?? String(e));
    if (!e.code?.startsWith?.("commander.")) console.error(error);
    if (
      process.argv[2] === "agent" ||
      process.argv.includes("--format=json") ||
      process.argv.includes("--json") ||
      process.argv.includes("json")
    )
      console.log(JSON.stringify({ schema: 1, complete: false, error }));
  }
}
