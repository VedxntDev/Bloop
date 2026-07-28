import { GitService } from "../git/git.service.ts";
import { getAgentModel } from "../ai/ai.config.ts";
import { renderMarkdown, logger } from "../utils/terminal.ts";
import { text, spinner, isCancel, confirm } from "@clack/prompts";
import { generateText } from "ai";
import fs from "node:fs";
import path from "node:path";
import chalk from "chalk";

export async function prCommand(baseOption?: string) {
  const git = new GitService();

  if (!git.isRepository()) {
    logger.error("The current directory is not a Git repository.");
    return;
  }

  const currentBranch = git.getCurrentBranch();
  const branches = git.getBranches();

  let base = baseOption?.trim();

  if (!base) {
    let defaultBase = "main";
    if (!branches.includes("main") && branches.includes("master")) {
      defaultBase = "master";
    }

    const input = await text({
      message: `Compare current branch "${currentBranch}" against base branch:`,
      initialValue: branches.includes(defaultBase) ? defaultBase : undefined,
      validate: (v) => {
        const s = (v ?? "").trim();
        if (!s) return "Base branch is required";
        if (!branches.includes(s)) return `Branch "${s}" does not exist`;
        if (s === currentBranch) return "Cannot compare branch to itself";
      },
    });

    if (isCancel(input) || !input.trim()) return;
    base = input.trim();
  }

  const s = spinner();
  s.start(`Analyzing diff and commits between "${base}" and "${currentBranch}"...`);

  let commits = [];
  let diff = "";
  try {
    commits = git.getCommitsBetween(base, currentBranch);
    diff = git.getDiffBetween(base, currentBranch);
  } catch (error: any) {
    s.stop("Failed to retrieve git comparisons.");
    logger.error(`Git Error: ${error.message || error}`);
    return;
  }

  if (!diff.trim() && commits.length === 0) {
    s.stop("No differences found.");
    logger.warn(`No commits or diff found between "${base}" and "${currentBranch}".`);
    return;
  }

  s.message("Bloop is generating your Pull Request summary...");

  try {
    const model = getAgentModel();
    const prompt = `
You are Bloop, a Git assistant. Generate a structured Pull Request (PR) description based on the changes between base branch "${base}" and current branch "${currentBranch}".
Here are the commits on "${currentBranch}":
${commits.map((c) => `- ${c.hash}: ${c.message} (${c.author})`).join("\n") || "none"}

Here is the diff:
${diff.slice(0, 15000)} ${diff.length > 15000 ? "\n...[diff truncated]" : ""}

Generate a high-quality Markdown description suitable for GitHub or GitLab. It MUST contain the following sections:
1. **Description / Summary**: A concise summary of the purpose of this PR and what problem it solves.
2. **Key Changes**: Bullet points listing the main technical changes grouped by component or file.
3. **Motivation & Context**: Why are these changes necessary? (Infer from commits/diff, or write a placeholder asking the developer to elaborate).
4. **Testing Considerations**: How can a reviewer verify these changes?
5. **Breaking Changes & Risks**: Are there any breaking changes, database migrations, or risks? (State "None detected" if none are apparent).

Make the formatting professional, clear, and ready to copy-paste. Return ONLY the markdown contents.
Do not wrap it in a markdown block itself (like \`\`\`markdown ... \`\`\`), just output the raw markdown text.
`;

    const { text: prBody } = await generateText({
      model,
      prompt,
    });

    s.stop("PR description generated successfully!");

    console.log(chalk.bold.cyan("\n================= PREVIEW ================="));
    console.log(renderMarkdown(prBody));
    console.log(chalk.bold.cyan("===========================================\n"));

    console.log(chalk.bold.yellow("Raw Markdown for copy-paste:\n"));
    console.log(prBody);
    console.log();

    const shouldSave = await confirm({
      message: "Would you like to save this description to PR_DESCRIPTION.md?",
      initialValue: false,
    });

    if (!isCancel(shouldSave) && shouldSave) {
      try {
        const filePath = path.join(process.cwd(), "PR_DESCRIPTION.md");
        fs.writeFileSync(filePath, prBody, "utf8");
        logger.success(`Saved description to ${filePath}`);
      } catch (error: any) {
        logger.error(`Failed to save file: ${error.message || error}`);
      }
    }

  } catch (error: any) {
    s.stop("Failed to generate PR description.");
    logger.error(`AI Error: ${error.message || error}`);
  }
}
