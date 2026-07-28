#!/usr/bin/env bun

import { Command } from "commander";
import { select, isCancel } from "@clack/prompts";
import { printBanner, logger } from "./src/utils/terminal.ts";
import { commitCommand } from "./src/commands/commit.ts";
import { statusCommand } from "./src/commands/status.ts";
import { branchCommand } from "./src/commands/branch.ts";
import { prCommand } from "./src/commands/pr.ts";
import { changelogCommand } from "./src/commands/changelog.ts";
import chalk from "chalk";

const program = new Command();

program
  .name("bloop")
  .description("Bloop - An intelligent AI-powered Git helper assistant")
  .version("1.0.0");

program
  .command("status")
  .description("Provide an intelligent, AI-powered summary of the repository status")
  .action(async () => {
    printBanner();
    await statusCommand();
  });

program
  .command("commit")
  .description("Analyze changes and suggest a Conventional Commit message with approval flow")
  .action(async () => {
    printBanner();
    await commitCommand();
  });

program
  .command("branch")
  .description("Assist with branch operations (list, create, switch, delete, compare) safely")
  .action(async () => {
    printBanner();
    await branchCommand();
  });

program
  .command("pr")
  .argument("[base]", "Base branch to compare against (e.g. main)")
  .description("Compare with a base branch and generate a structured Pull Request description")
  .action(async (base) => {
    printBanner();
    await prCommand(base);
  });

program
  .command("changelog")
  .argument("[range]", "Commit range (e.g. v1.0.0..HEAD or commit1..commit2)")
  .description("Generate a categorized Markdown changelog between two Git references")
  .action(async (range) => {
    printBanner();
    await changelogCommand(range);
  });

async function runMenu() {
  printBanner();
  
  const choice = await select({
    message: "Welcome to Bloop! Choose a command to run:",
    options: [
      { value: "status", label: "Status Summary", hint: "Show files & AI repo summary" },
      { value: "commit", label: "Commit Suggestions", hint: "Stage & generate commit message" },
      { value: "branch", label: "Branch Workflows", hint: "Create, switch, delete, compare branches" },
      { value: "pr", label: "Pull Request Summary", hint: "Generate a PR description" },
      { value: "changelog", label: "Changelog Generation", hint: "Create release notes from Git log" },
      { value: "exit", label: "Exit Bloop" },
    ],
  });

  if (isCancel(choice) || choice === "exit") {
    console.log(chalk.dim("\nGoodbye!\n"));
    process.exit(0);
  }

  switch (choice) {
    case "status":
      await statusCommand();
      break;
    case "commit":
      await commitCommand();
      break;
    case "branch":
      await branchCommand();
      break;
    case "pr":
      await prCommand();
      break;
    case "changelog":
      await changelogCommand();
      break;
  }
}

program
  .command("hi")
  .description("Start Bloop directly in interactive menu mode")
  .action(async () => {
    await runMenu();
  });

program
  .command("hello")
  .description("Start Bloop directly in interactive menu mode")
  .action(async () => {
    await runMenu();
  });

program
  .command("menu")
  .description("Start Bloop directly in interactive menu mode")
  .action(async () => {
    await runMenu();
  });

// Default action: If no command is provided, show the interactive menu
program.action(async () => {
  await runMenu();
});

await program.parseAsync(process.argv);
