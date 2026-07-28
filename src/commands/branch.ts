import { GitService } from "../git/git.service.ts";
import { getAgentModel } from "../ai/ai.config.ts";
import { renderMarkdown, logger } from "../utils/terminal.ts";
import { select, text, confirm, isCancel, spinner } from "@clack/prompts";
import { generateText } from "ai";
import chalk from "chalk";

export async function branchCommand() {
  const git = new GitService();

  if (!git.isRepository()) {
    logger.error("The current directory is not a Git repository.");
    return;
  }

  const currentBranch = git.getCurrentBranch();

  console.log(chalk.bold.cyan(`\n🌿 Branch Workflow Assistant (Current: ${currentBranch})`));

  const choice = await select({
    message: "What branch action would you like to perform?",
    options: [
      { value: "list", label: "List branches" },
      { value: "create", label: "Create a new branch" },
      { value: "switch", label: "Switch to a different branch" },
      { value: "delete", label: "Delete a branch" },
      { value: "compare", label: "Compare current branch to a base branch" },
      { value: "exit", label: "Exit menu" },
    ],
  });

  if (isCancel(choice) || choice === "exit") {
    return;
  }

  switch (choice) {
    case "list":
      await listBranches(git, currentBranch);
      break;
    case "create":
      await createBranch(git);
      break;
    case "switch":
      await switchBranch(git, currentBranch);
      break;
    case "delete":
      await deleteBranch(git, currentBranch);
      break;
    case "compare":
      await compareBranch(git, currentBranch);
      break;
  }
}

async function listBranches(git: GitService, currentBranch: string) {
  const branches = git.getBranches();
  console.log(chalk.bold.cyan("\n--- Repository Branches ---"));
  branches.forEach((b) => {
    if (b === currentBranch) {
      console.log(chalk.green(`*  ${b} (current)`));
    } else {
      console.log(`   ${b}`);
    }
  });
  console.log();
}

async function createBranch(git: GitService) {
  const isDirty = git.hasUncommittedChanges();
  if (isDirty) {
    logger.warn("You have uncommitted changes in your working tree.");
    const proceed = await confirm({
      message: "Do you want to create and switch to a new branch anyway?",
      initialValue: true,
    });
    if (isCancel(proceed) || !proceed) return;
  }

  const name = await text({
    message: "Enter the name for the new branch:",
    validate: (v) => {
      const s = (v ?? "").trim();
      if (!s) return "Branch name is required";
      if (s.includes(" ")) return "Branch name cannot contain spaces";
      if (git.getBranches().includes(s)) return "Branch already exists";
    },
  });

  if (isCancel(name) || !name.trim()) return;

  try {
    const output = git.createBranch(name.trim());
    logger.success(`Created and switched to branch: "${name.trim()}"`);
    console.log(chalk.dim(output));
  } catch (error: any) {
    logger.error(`Failed to create branch: ${error.message || error}`);
  }
}

async function switchBranch(git: GitService, currentBranch: string) {
  const branches = git.getBranches();
  const switchable = branches.filter((b) => b !== currentBranch);

  if (switchable.length === 0) {
    logger.info("No other branches exist in the repository.");
    return;
  }

  const target = await select({
    message: "Select a branch to switch to:",
    options: switchable.map((b) => ({ value: b, label: b })),
  });

  if (isCancel(target)) return;

  const isDirty = git.hasUncommittedChanges();
  if (isDirty) {
    logger.warn("You have uncommitted changes in your working tree.");
    const proceed = await confirm({
      message: "Switching branches may discard or carry over uncommitted changes. Switch anyway?",
      initialValue: false,
    });
    if (isCancel(proceed) || !proceed) return;
  }

  try {
    const output = git.switchBranch(target);
    logger.success(`Switched to branch: "${target}"`);
    console.log(chalk.dim(output));
  } catch (error: any) {
    logger.error(`Failed to switch branch: ${error.message || error}`);
  }
}

async function deleteBranch(git: GitService, currentBranch: string) {
  const branches = git.getBranches();
  const deletable = branches.filter((b) => b !== currentBranch);

  if (deletable.length === 0) {
    logger.info("No other branches exist to delete.");
    return;
  }

  const target = await select({
    message: "Select a branch to delete:",
    options: deletable.map((b) => ({ value: b, label: b })),
  });

  if (isCancel(target)) return;

  logger.warn(`You are about to delete branch "${target}".`);
  const confirmDelete = await confirm({
    message: `Are you absolutely sure you want to delete branch "${target}"? This operation cannot be undone.`,
    initialValue: false,
  });

  if (isCancel(confirmDelete) || !confirmDelete) {
    logger.info("Branch deletion canceled.");
    return;
  }

  try {
    // Attempt normal delete
    let output = "";
    try {
      output = git.deleteBranch(target, false);
    } catch {
      // Prompt for force delete if not fully merged
      logger.warn(`Branch "${target}" is not fully merged into the current branch.`);
      const force = await confirm({
        message: "Force delete branch anyway?",
        initialValue: false,
      });
      if (isCancel(force) || !force) return;
      output = git.deleteBranch(target, true);
    }
    logger.success(`Deleted branch: "${target}"`);
    console.log(chalk.dim(output));
  } catch (error: any) {
    logger.error(`Failed to delete branch: ${error.message || error}`);
  }
}

async function compareBranch(git: GitService, currentBranch: string) {
  const branches = git.getBranches();
  const targets = branches.filter((b) => b !== currentBranch);
  
  // Default base guess
  let defaultBase = "main";
  if (!branches.includes("main") && branches.includes("master")) {
    defaultBase = "master";
  }

  const baseInput = await text({
    message: "Enter the base branch to compare against:",
    initialValue: targets.includes(defaultBase) ? defaultBase : undefined,
    validate: (v) => {
      const s = (v ?? "").trim();
      if (!s) return "Base branch is required";
      if (!branches.includes(s)) return `Branch "${s}" does not exist`;
      if (s === currentBranch) return "Cannot compare branch to itself";
    },
  });

  if (isCancel(baseInput) || !baseInput.trim()) return;

  const base = baseInput.trim();

  const s = spinner();
  s.start(`Comparing current branch "${currentBranch}" against "${base}"...`);

  try {
    const diff = git.getDiffBetween(base, currentBranch);
    const commits = git.getCommitsBetween(base, currentBranch);

    if (!diff.trim() && commits.length === 0) {
      s.stop("Branches are identical.");
      logger.info(`"${currentBranch}" is fully caught up and identical to "${base}".`);
      return;
    }

    const model = getAgentModel();
    const prompt = `
You are Bloop, a friendly AI Git assistant. Summarize the differences between the current branch "${currentBranch}" and the base branch "${base}".
Here are the commits added on "${currentBranch}":
${commits.map((c) => `- ${c.hash}: ${c.message} (${c.author})`).join("\n") || "none"}

Here is the diff:
${diff.slice(0, 12000)} ${diff.length > 12000 ? "\n...[diff truncated]" : ""}

Provide a clean, styled Markdown overview containing:
1. **Summary of branch status**: Briefly summarize what this branch does and how many commits ahead it is.
2. **Key Changes**: Bullet points of files modified and the key modifications.
3. **Verdict/Suggestions**: Safe to merge, requires review, or any potential conflicts/actions.

Use developer-friendly language and clean markdown structure.
`;

    const { text: summaryText } = await generateText({
      model,
      prompt,
    });

    s.stop("Comparison complete:");
    console.log(renderMarkdown(summaryText));
    console.log();
  } catch (error: any) {
    s.stop("Failed to compare branches.");
    logger.error(`AI Error: ${error.message || error}`);
  }
}
