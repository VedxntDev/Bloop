import { generateText } from "ai";
import { GitService } from "../git/git.service.ts";
import { getAgentModel } from "../ai/ai.config.ts";
import { logger } from "../utils/terminal.ts";
import { spinner, select, confirm, text, isCancel } from "@clack/prompts";
import { execSync } from "node:child_process";
import chalk from "chalk";

async function promptStageChanges(git: GitService): Promise<boolean> {
  const status = git.getStatus();
  if (status.staged.length > 0) return true;

  if (status.unstaged.length === 0 && status.untracked.length === 0) {
    logger.warn("No changes detected in the repository to commit.");
    return false;
  }

  logger.info("No changes are staged for commit.");
  const shouldStage = await confirm({
    message: "Would you like to stage all current changes (git add .)?",
    initialValue: true,
  });

  if (isCancel(shouldStage) || !shouldStage) {
    logger.warn("Commit aborted: No staged changes.");
    return false;
  }

  try {
    execSync("git add .", { cwd: process.cwd() });
    logger.success("Staged all changes successfully.");
    return true;
  } catch (error: any) {
    logger.error(`Failed to stage changes: ${error.message}`);
    return false;
  }
}

export async function commitCommand() {
  const git = new GitService();

  if (!git.isRepository()) {
    logger.error("The current directory is not a Git repository.");
    return;
  }

  const hasStaged = await promptStageChanges(git);
  if (!hasStaged) return;

  const diff = git.getStagedDiff();
  if (!diff.trim()) {
    logger.warn("Staged diff is empty. Nothing to commit.");
    return;
  }

  let finalMessage = "";
  let loop = true;

  const s = spinner();

  while (loop) {
    s.start("Bloop is analyzing changes and generating commit message...");

    let generatedMessage = "";
    try {
      const model = getAgentModel();
      const prompt = `
You are Bloop, a Git assistant. Generate a concise and meaningful Conventional Commit message based on this git diff.
Follow the Conventional Commits specification:
- Prefix the message with a type: feat, fix, docs, style, refactor, test, chore, ci, etc.
- Follow with an optional scope in parentheses, then a colon and a space, and a short description.
- Use the imperative mood, present tense (e.g. "change", not "changed" or "changes").
- If the changes are complex, add a blank line and a concise body.
- The summary line should be under 50 characters, and body lines under 72 characters.

Do not output any markdown formatting, code blocks, explanation or meta-text. Return ONLY the commit message itself.

Here is the diff:
${diff.slice(0, 10000)} ${diff.length > 10000 ? "\n...[diff truncated]" : ""}
`;

      const { text: resultText } = await generateText({
        model,
        prompt,
      });

      generatedMessage = resultText.trim();
      s.stop("Commit message generated!");
    } catch (error: any) {
      s.stop("Failed to generate commit message.");
      logger.error(`AI Error: ${error.message || error}`);
      
      // Prompt for manual entry if AI fails
      const manualMsg = await text({
        message: "Enter commit message manually:",
        validate: (v) => (!v.trim() ? "Commit message cannot be empty" : undefined),
      });
      if (isCancel(manualMsg) || !manualMsg.trim()) {
        logger.warn("Commit aborted.");
        return;
      }
      generatedMessage = manualMsg.trim();
    }

    console.log(chalk.bold.cyan("\n--- Suggested Commit Message ---"));
    console.log(chalk.yellow(generatedMessage));
    console.log(chalk.bold.cyan("--------------------------------\n"));

    const choice = await select({
      message: "What would you like to do?",
      options: [
        { value: "approve", label: "Approve and commit" },
        { value: "edit", label: "Edit message" },
        { value: "retry", label: "Regenerate message" },
        { value: "cancel", label: "Cancel" },
      ],
    });

    if (isCancel(choice) || choice === "cancel") {
      logger.warn("Commit aborted.");
      return;
    }

    if (choice === "retry") {
      continue;
    }

    if (choice === "edit") {
      const edited = await text({
        message: "Edit commit message:",
        initialValue: generatedMessage,
        validate: (v) => (!v.trim() ? "Commit message cannot be empty" : undefined),
      });

      if (isCancel(edited) || !edited.trim()) {
        logger.warn("Commit aborted.");
        return;
      }
      finalMessage = edited.trim();
      loop = false;
    }

    if (choice === "approve") {
      finalMessage = generatedMessage;
      loop = false;
    }
  }

  // Final confirmation step and commit execution
  logger.info(`Committing with message: "${finalMessage.split("\n")[0]}"`);
  
  try {
    const output = git.commit(finalMessage);
    logger.success("Successfully committed changes!");
    console.log(chalk.dim(output));
  } catch (error: any) {
    logger.error(`Failed to commit: ${error.message || error}`);
  }
}
