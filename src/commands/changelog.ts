import { GitService } from "../git/git.service.ts";
import { getAgentModel } from "../ai/ai.config.ts";
import { renderMarkdown, logger } from "../utils/terminal.ts";
import { text, spinner, isCancel, confirm } from "@clack/prompts";
import { generateText } from "ai";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import chalk from "chalk";

export async function changelogCommand(rangeOption?: string) {
  const git = new GitService();

  if (!git.isRepository()) {
    logger.error("The current directory is not a Git repository.");
    return;
  }

  let range = rangeOption?.trim();

  if (!range) {
    // Attempt to guess range by finding the last tag
    let lastTag = "";
    try {
      lastTag = execSync("git describe --tags --abbrev=0", {
        cwd: process.cwd(),
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    } catch {
      // No tags found
    }

    const initialVal = lastTag ? `${lastTag}..HEAD` : "";
    const promptMessage = lastTag
      ? `Enter commit range (found tag "${lastTag}"):`
      : "Enter commit range (e.g. v1.0.0..v1.1.0 or commit1..commit2):";

    const input = await text({
      message: promptMessage,
      placeholder: lastTag ? `${lastTag}..HEAD` : "HEAD~5..HEAD",
      initialValue: initialVal,
      validate: (v) => {
        const s = (v ?? "").trim();
        if (!s) return "Range is required";
        if (!s.includes("..")) return 'Range must contain ".." (e.g. tag..HEAD)';
      },
    });

    if (isCancel(input) || !input.trim()) return;
    range = input.trim();
  }

  const parts = range.split("..");
  const base = parts[0]?.trim() || "";
  const target = parts[1]?.trim() || "";

  const s = spinner();
  s.start(`Fetching commits in range "${range}"...`);

  let commits = [];
  let diff = "";
  try {
    commits = git.getCommitsBetween(base, target);
    diff = git.getDiffBetween(base, target);
  } catch (error: any) {
    s.stop("Failed to retrieve commits for range.");
    logger.error(`Git Error: ${error.message || error}`);
    return;
  }

  if (commits.length === 0) {
    s.stop("No commits found.");
    logger.warn(`No commits found in range "${range}".`);
    return;
  }

  s.message("Bloop is generating the changelog...");

  try {
    const model = getAgentModel();
    const prompt = `
You are Bloop, a Git assistant. Generate a professional and structured Markdown Changelog / Release Notes based on the following commit history and git diff.

Commit history:
${commits.map((c) => `- ${c.hash}: ${c.message} (${c.author})`).join("\n")}

Git diff (abbreviated):
${diff.slice(0, 10000)} ${diff.length > 10000 ? "\n...[diff truncated]" : ""}

Generate a clean, beautiful changelog. Do not just list raw commit messages; synthesize them into concise summaries and group them logically under these headers:
- 🚀 Features
- 🐛 Bug Fixes
- 🔧 Maintenance & Refactoring
- 📝 Documentation
- ⚠️ Breaking Changes (Highlight these clearly if any exist)

If there are no entries for a specific section, omit that section.
At the top, include a title like "## Changelog (${range})" and a brief 1-sentence intro summarizing the release theme (e.g., "This release focuses on improving authentication and resolving CLI bugs").
Return ONLY the raw markdown content without any wrapper code blocks like \`\`\`markdown ... \`\`\`.
`;

    const { text: changelogMarkdown } = await generateText({
      model,
      prompt,
    });

    s.stop("Changelog generated!");

    console.log(chalk.bold.cyan("\n================= PREVIEW ================="));
    console.log(renderMarkdown(changelogMarkdown));
    console.log(chalk.bold.cyan("===========================================\n"));

    console.log(chalk.bold.yellow("Raw Markdown for copy-paste:\n"));
    console.log(changelogMarkdown);
    console.log();

    const shouldSave = await confirm({
      message: "Would you like to save this changelog to CHANGELOG.md?",
      initialValue: false,
    });

    if (!isCancel(shouldSave) && shouldSave) {
      try {
        const filePath = path.join(process.cwd(), "CHANGELOG.md");
        
        let fileContent = changelogMarkdown;
        if (fs.existsSync(filePath)) {
          // Prepend to existing changelog
          const existing = fs.readFileSync(filePath, "utf8");
          fileContent = `${changelogMarkdown}\n\n---\n\n${existing}`;
        }
        
        fs.writeFileSync(filePath, fileContent, "utf8");
        logger.success(`Saved and updated ${filePath}`);
      } catch (error: any) {
        logger.error(`Failed to save file: ${error.message || error}`);
      }
    }

  } catch (error: any) {
    s.stop("Failed to generate changelog.");
    logger.error(`AI Error: ${error.message || error}`);
  }
}
