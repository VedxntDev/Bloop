# Bloop 🤖

Bloop is an intelligent, AI-powered Git and GitHub workflow CLI helper assistant. It understands the context of your repository, staged and unstaged code changes, branch history, and helps automate common development workflows safely.

Bloop uses **TypeScript**, the **Bun runtime**, and the **Vercel AI SDK** with **OpenRouter** to interact with LLMs, providing a beautiful terminal user interface (TUI) powered by **Chalk** and **Clack Prompts**.

---

## Features

1. **`bloop status` — Intelligent Repository Summary**
   * Inspects staged, unstaged, and untracked changes, as well as upstream sync status.
   * Feeds the state to the AI to generate a natural, developer-friendly 2-3 sentence overview of what you are working on and what step to take next.

2. **`bloop commit` — Smart Conventional Commit Suggestions**
   * Automatically prompts you to stage files (e.g. `git add .`) if none are staged.
   * Feeds the actual staged file diff into the AI to write a concise Conventional Commit message (`feat`, `fix`, `docs`, etc.).
   * Allows you to approve/commit, manually edit, regenerate, or cancel.
   * **Never commits automatically** without explicit confirmation.

3. **`bloop branch` — Safe Branch Workflows**
   * Provides an interactive menu to List, Create, Switch, and Delete branches.
   * Warns you before switching or creating branches if you have uncommitted files.
   * Requires strict confirmation before deleting branches.
   * Includes a **Compare** action that analyzes commit history and diffs between your branch and a base branch (e.g., `main`), providing an AI-generated summary of differences.

4. **`bloop pr` — Pull Request Descriptions**
   * Compares your current branch to a base branch.
   * Extracts commits and code changes to construct a structured PR description including: **Summary, Key Changes, Motivation & Context, Testing Considerations, and Risks/Breaking Changes**.
   * Provides both a beautiful terminal preview and the raw Markdown for easy copy-pasting into GitHub/GitLab, with an option to save to `PR_DESCRIPTION.md`.

5. **`bloop changelog` — categorized Markdown Release Notes**
   * Scans commit ranges (e.g. `v1.0.0..v1.1.0` or `v2.0.0..HEAD`).
   * Automatically detects and suggests the latest git tag as a starting reference.
   * Uses AI to group commits into categorized Markdown notes: **Features, Bug Fixes, Maintenance & Refactoring, Documentation, and Breaking Changes**.
   * Allows you to review, copy raw markdown, or save/prepend it to a `CHANGELOG.md` file.

---

## Installation & Setup

### Prerequisites

Bloop requires the [Bun runtime](https://bun.sh/). If you do not have it, install it using:
```bash
curl -fsSL https://bun.sh/install | bash
```

### 1. Install Dependencies

Navigate to the `Bloop` directory and install the packages:
```bash
cd Bloop
bun install
```

### 2. Configure API Keys

Bloop relies on **OpenRouter** to run language models. Create a `.env` file in the `Bloop` directory (or use the one in the parent workspace):

```env
OPENROUTER_API_KEY="your_openrouter_api_key_here"
OPENROUTER_DEFAULT_MODEL="google/gemini-2.5-flash"  # Or any other model
```

---

## Usage

You can run Bloop directly using Bun:

```bash
# Start the interactive main menu (any of these work)
bun index.ts
bun index.ts hi
bun index.ts hello
bun index.ts menu

# Directly execute commands
bun index.ts status
bun index.ts commit
bun index.ts branch
bun index.ts pr [base-branch]
bun index.ts changelog [range]
```

### Creating a Global Alias

To run Bloop from anywhere on your system, you can add a shell alias in your `.zshrc` or `.bashrc`:

```bash
alias bloop="bun /absolute/path/to/openclaw/Bloop/index.ts"
```

Then simply use `bloop` inside any Git repository!

---

## Safety & Guardrails

* **Read-Only Actions**: Status, diffs, and AI generation are read-only.
* **No Auto-Commit**: Bloop will never run `git commit` without showing you the message first and getting your approval.
* **Branch Protection**: You will be warned about uncommitted files during switch/create branch actions, and branch deletions require explicit confirmation.
