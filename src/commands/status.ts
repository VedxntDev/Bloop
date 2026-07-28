import { generateText } from "ai";
import { GitService } from "../git/git.service.ts";
import { getAgentModel } from "../ai/ai.config.ts";
import { renderMarkdown, logger } from "../utils/terminal.ts";
import { spinner } from "@clack/prompts";
import chalk from "chalk";

export async function statusCommand() {
  const git = new GitService();

  if (!git.isRepository()) {
    logger.error("The current directory is not a Git repository.");
    return;
  }

  const status = git.getStatus();

  console.log(chalk.bold.cyan(`\n📦 Git Status (Branch: ${status.currentBranch})`));
  
  if (status.ahead > 0 || status.behind > 0) {
    let syncStr = "Status: ";
    if (status.ahead > 0) syncStr += chalk.green(`ahead of upstream by ${status.ahead} commit(s) `);
    if (status.behind > 0) syncStr += chalk.red(`behind upstream by ${status.behind} commit(s)`);
    console.log(syncStr);
  }

  console.log();

  if (status.staged.length > 0) {
    console.log(chalk.green("Staged changes (ready to commit):"));
    status.staged.forEach((f) => console.log(chalk.green(`  ✓  ${f}`)));
    console.log();
  }

  if (status.unstaged.length > 0) {
    console.log(chalk.yellow("Unstaged changes (not staged for commit):"));
    status.unstaged.forEach((f) => console.log(chalk.yellow(`  ⚠  ${f}`)));
    console.log();
  }

  if (status.untracked.length > 0) {
    console.log(chalk.dim("Untracked files:"));
    status.untracked.forEach((f) => console.log(chalk.dim(`  ?  ${f}`)));
    console.log();
  }

  if (status.staged.length === 0 && status.unstaged.length === 0 && status.untracked.length === 0) {
    console.log(chalk.green("✨ Clean working directory. Nothing to commit."));
    console.log();
  }

  // AI intelligent status analysis
  const s = spinner();
  s.start("Bloop is analyzing repository state...");

  try {
    const model = getAgentModel();
    const prompt = `
You are Bloop, a helpful and developer-friendly AI Git CLI assistant.
Analyze the current Git repository state:
- Branch: ${status.currentBranch}
- Staged files: ${status.staged.join(", ") || "none"}
- Unstaged files: ${status.unstaged.join(", ") || "none"}
- Untracked files: ${status.untracked.join(", ") || "none"}
- Commits ahead of upstream: ${status.ahead}
- Commits behind upstream: ${status.behind}

Provide a short, developer-friendly summary (2-3 sentences max) of the current status, and give a quick tip on what they should do next (e.g. recommend "bloop commit" if they have staged changes, suggest committing unstaged files, or pushing if they are ahead).
Keep it conversational, professional, and concise. Do not mention HTML or markdown tags in your response except basic markdown backticks for commands.
`;

    const { text } = await generateText({
      model,
      prompt,
    });

    s.stop("Repository analysis complete:");
    console.log(renderMarkdown(text));
    console.log();
  } catch (error: any) {
    s.stop("Repository analysis failed");
    logger.dim(`Note: AI summary unavailable (${error.message || error})`);
  }
}
