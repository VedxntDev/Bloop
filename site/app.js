(() => {
  const SCENARIOS = {
    partial: {
      branchCaption: "feature/expiry vs origin/main",
      repoMeta:
        "HEAD 3ac71d2 | merge-base origin/main 19f04a1 | upstream 1 ahead",
      before: {
        committed: [
          { path: "src/session.ts", note: "token expiry check (1st hunk)" },
        ],
        staged: [
          {
            path: "src/session.ts",
            note: "zero-expiry boundary fix (2nd hunk)",
          },
        ],
        local: [
          {
            path: "tests/expiry.test.ts",
            note: "untracked regression test",
            kind: "untracked",
          },
          { path: "README.md", note: "unstaged local notes", kind: "unstaged" },
        ],
        summary:
          "Your local tests cover the zero-expiry fix and regression file, but a reviewer checking out HEAD only sees the first hunk in src/session.ts.",
        exitCheck: 0,
        exitPolicy: 1,
      },
      after: {
        committed: [
          { path: "src/session.ts", note: "expiry check + zero-boundary fix" },
          { path: "tests/expiry.test.ts", note: "regression test committed" },
        ],
        staged: [],
        local: [
          {
            path: "README.md",
            note: "unstaged local notes (kept out of PR)",
            kind: "unstaged",
          },
        ],
        summary:
          "Committing the second hunk and regression test updated HEAD to 49bd821. Unrelated README.md edits stay safely local.",
        exitCheck: 0,
        exitPolicy: 0,
      },
      customHead: "49bd821",
      baseSha: "19f04a1",
      policyViolationsBefore: [
        {
          id: "policy.partial-staging",
          level: "error",
          path: "src/session.ts",
          msg: "File changed in both HEAD and staged index",
        },
        {
          id: "scope.untracked-test",
          level: "warning",
          path: "tests/expiry.test.ts",
          msg: "Untracked test file will not ship with HEAD",
        },
      ],
    },
    policy: {
      branchCaption: "fix/auth-headers vs origin/main",
      repoMeta:
        "HEAD 8d210f9 | merge-base origin/main 71c40b2 | upstream synced",
      before: {
        committed: [
          { path: "src/auth/headers.ts", note: "header validation update" },
        ],
        staged: [{ path: "src/auth/headers.ts", note: "partial cleanup hunk" }],
        local: [
          {
            path: ".env.local",
            note: "untracked secret file matches policy block",
            kind: "untracked",
          },
        ],
        summary:
          "Policy rule blockUntrackedPatterns flags .env.local and failOnPartialStaging catches the split edit in src/auth/headers.ts, returning exit code 1.",
        exitCheck: 0,
        exitPolicy: 1,
      },
      after: {
        committed: [
          {
            path: "src/auth/headers.ts",
            note: "complete header validation update",
          },
        ],
        staged: [],
        local: [],
        summary:
          "Staged hunk committed cleanly and untracked .env.local removed from working tree. Policy check passes with exit code 0.",
        exitCheck: 0,
        exitPolicy: 0,
      },
      customHead: "a71bc44",
      baseSha: "71c40b2",
      policyViolationsBefore: [
        {
          id: "policy.blocked-untracked",
          level: "error",
          path: ".env.local",
          msg: "Matches blocked pattern .env.*",
        },
        {
          id: "policy.partial-staging",
          level: "error",
          path: "src/auth/headers.ts",
          msg: "Partial staging violates policy",
        },
      ],
    },
    "missing-base": {
      branchCaption: "feat/cli-output vs origin/release-2",
      repoMeta: "HEAD c18e904 | base origin/release-2 missing locally",
      before: {
        committed: [],
        staged: [{ path: "src/render/json.ts", note: "staged locally" }],
        local: [
          {
            path: "tests/json.test.ts",
            note: "untracked test",
            kind: "untracked",
          },
        ],
        summary:
          "When the requested base ref does not exist locally, Bloop refuses to emit a misleading empty summary and exits with code 2.",
        exitCheck: 2,
        exitPolicy: 2,
      },
      after: {
        committed: [
          { path: "src/render/json.ts", note: "schema v1 JSON formatter" },
          { path: "tests/json.test.ts", note: "JSON snapshot fixture test" },
        ],
        staged: [],
        local: [],
        summary:
          "With --base origin/main resolved and changes committed to HEAD e552a19, analysis completes cleanly with exit code 0.",
        exitCheck: 0,
        exitPolicy: 0,
      },
      customHead: "e552a19",
      baseSha: "19f04a1",
      policyViolationsBefore: [
        {
          id: "base.unresolved",
          level: "error",
          path: "origin/release-2",
          msg: "Reference not found in local git database",
        },
      ],
    },
  };

  const COMMAND_DOCS = {
    verify: {
      title: "bloop verify -- <command>",
      desc: "Run a trusted command in a temporary clone of HEAD. This is not a sandbox. Dependencies are not installed automatically.",
      example: "$ bloop verify --timeout 60 -- node --test",
      rows: [
        ["--json", "Emit local evidence without command logs."],
        [
          "Result",
          "Bound to the exact commit for 24 hours. A passing command does not guarantee that every test ran.",
        ],
      ],
    },
    doctor: {
      title: "bloop doctor",
      desc: "Find the active executable, upstream, default base and shallow history.",
      example: "$ bloop doctor",
      rows: [
        [
          "Setup",
          "Compare the PATH entry with the executable you intended to run.",
        ],
      ],
    },
    agent: {
      title: "bloop agent --base origin/main",
      desc: "Get a JSON preflight result with one recommended action. Keep local paths private.",
      example: "$ bloop agent --base origin/main",
      rows: [
        ["--policy", "Evaluate a local policy before the agent finishes."],
      ],
    },
    init: {
      title: "bloop init --hook",
      desc: "Preview an advisory pre-push hook. Existing hooks are preserved. The hook expects bloop on PATH.",
      example: "$ bloop init --hook",
      rows: [["--remove", "Remove the unchanged Bloop hook."]],
    },
    diff: {
      title: "bloop diff",
      desc: "Read local edits without changing the index.",
      example: "$ bloop diff --staged",
      rows: [["--staged", "Inspect the next commit."]],
    },
    check: {
      title: "bloop check --base origin/main",
      desc: "Read-only preflight inspection separating committed PR scope from staged index and working-tree changes. Runs completely offline with zero Git writes.",
      example: `$ bloop check --base origin/main
$ bloop check --base origin/main --explain
$ bloop check --base origin/main --format md
$ bloop check --base origin/main --json
$ bloop check --base origin/main --policy .bloop.policy.json`,
      rows: [
        [
          "--base <ref>",
          "Compare HEAD against the merge base of an explicit ref (defaults to remote HEAD if unambiguous).",
        ],
        ["--explain", "Show Git commands for inspecting the reported scopes."],
        [
          "--format md",
          "Emit reviewer-safe Markdown containing committed changes only (omits untracked and unstaged paths).",
        ],
        [
          "--json",
          "Output versioned schema 1 JSON with full object IDs; diagnostics go to stderr.",
        ],
        [
          "--policy <file>",
          "Evaluate declarative JSON policy rules locally; returns exit code 1 on violations.",
        ],
      ],
    },
    status: {
      title: "bloop status",
      desc: "Displays branch name, upstream ahead/behind state (or upstream unknown), and scoped file status using the shared snapshot model.",
      example: `$ bloop status
$ bloop status --explain`,
      rows: [
        [
          "--explain",
          "Explain staged, unstaged, and upstream state alongside equivalent git commands.",
        ],
        ["Network use", "Status reads local Git data only."],
      ],
    },
    commit: {
      title: "bloop commit",
      desc: "Previews staged paths first and warns on partially staged files. Replaces blind git add . shortcuts with explicit selection and always requires confirmation before committing.",
      example: `$ bloop commit`,
      rows: [
        [
          "Staged preview",
          "Shows staged files and flags paths modified in both index and working tree.",
        ],
        [
          "Approval flow",
          "Edit, approve or cancel. Both generated and edited messages require explicit approval.",
        ],
      ],
    },
    pr: {
      title: "bloop pr [base]",
      desc: "Constructs a structured Pull Request description strictly from committed scope (merge-base..HEAD). Detects repository templates, prints to stdout by default, and confirms before writing PR_DESCRIPTION.md.",
      example: `$ bloop pr origin/main`,
      rows: [
        [
          "[base]",
          "Base branch or ref to compare against (defaults to cached origin/HEAD).",
        ],
        [
          "--save",
          "Optional file output; asks for confirmation before creating or overwriting.",
        ],
      ],
    },
    branch: {
      title: "bloop branch",
      desc: "Interactive branch workflow for listing, creating, switching, safely deleting, and comparing branches while surfacing untracked files, conflicts, and worktree state.",
      example: `$ bloop branch`,
      rows: [
        [
          "Switch / Create",
          "Warns when uncommitted changes or conflicts exist in the working tree.",
        ],
        [
          "Safe delete",
          "Shows a count of commits outside HEAD. Forced deletion is unavailable.",
        ],
      ],
    },
    changelog: {
      title: "bloop changelog [range]",
      desc: "Builds categorized Markdown release notes over explicit tag or commit ranges (such as v1.0.0..HEAD), checking for duplicate release headings before prepending CHANGELOG.md.",
      example: `$ bloop changelog v1.0.0..HEAD`,
      rows: [
        [
          "[range]",
          "Two-dot Git commit or tag range (uses the nearest reachable tag when omitted).",
        ],
        [
          "--save",
          "Previews output first and checks for duplicate headings before prepending.",
        ],
      ],
    },
  };

  // Interactive Playground State
  let activeScenarioKey = "partial";
  let activeMode = "check";
  let activeStep = "before";
  let simState = cloneState(SCENARIOS.partial.before);

  function cloneState(src) {
    return {
      committed: src.committed.map((f) => ({ ...f })),
      staged: src.staged.map((f) => ({ ...f })),
      local: src.local.map((f) => ({ ...f })),
      summary: src.summary,
      exitCheck: src.exitCheck,
      exitPolicy: src.exitPolicy,
    };
  }

  const header = document.getElementById("site-header");
  const navToggle = document.getElementById("nav-toggle");
  const siteNav = document.getElementById("site-nav");
  const branchCaption = document.getElementById("sim-branch-caption");
  const repoMeta = document.getElementById("sim-repo-meta");
  const bucketCommitted = document.getElementById("bucket-committed");
  const bucketStaged = document.getElementById("bucket-staged");
  const bucketLocal = document.getElementById("bucket-local");
  const simSummary = document.getElementById("sim-summary");
  const simCommand = document.getElementById("sim-command");
  const simOutput = document.getElementById("sim-output");
  const simExitCode = document.getElementById("sim-exit-code");
  const copySimBtn = document.getElementById("copy-sim-cmd");
  const presetBeforeBtn = document.getElementById("preset-before");
  const presetAfterBtn = document.getElementById("preset-after");

  function escapeHtml(str) {
    return str
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  }

  function renderBucket(container, items, bucketType) {
    container.innerHTML = "";
    if (!items.length) {
      const p = document.createElement("p");
      p.className = "empty-bucket";
      p.textContent =
        bucketType === "committed"
          ? "No committed files relative to base."
          : "None.";
      container.appendChild(p);
      return;
    }

    items.forEach((item, index) => {
      const li = document.createElement("li");
      li.className = "file-row";

      const main = document.createElement("div");
      main.className = "file-row-main";

      const pathSpan = document.createElement("span");
      pathSpan.className = "file-path";
      pathSpan.textContent = item.path;

      const noteSpan = document.createElement("span");
      noteSpan.className = "file-note";
      noteSpan.textContent = item.note;

      main.appendChild(pathSpan);
      main.appendChild(noteSpan);
      li.appendChild(main);

      if (
        bucketType === "local" &&
        !item.path.startsWith(".env") &&
        activeScenarioKey !== "missing-base"
      ) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "file-action";
        btn.textContent = "Stage";
        btn.addEventListener("click", () => {
          const [moved] = simState.local.splice(index, 1);
          if (moved) {
            simState.staged.push({
              path: moved.path,
              note: "staged for next commit",
            });
            activeStep = "custom";
            updatePresetButtons();
            renderPlayground();
          }
        });
        li.appendChild(btn);
      } else if (
        bucketType === "staged" &&
        activeScenarioKey !== "missing-base"
      ) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "file-action";
        btn.textContent = "Commit";
        btn.addEventListener("click", () => {
          const [moved] = simState.staged.splice(index, 1);
          if (moved) {
            simState.didCommit = true;
            const existing = simState.committed.find(
              (c) => c.path === moved.path,
            );
            if (existing) {
              existing.note = "committed in HEAD (updated)";
            } else {
              simState.committed.push({
                path: moved.path,
                note: "committed in HEAD",
              });
            }
            activeStep = "custom";
            updatePresetButtons();
            renderPlayground();
          }
        });
        li.appendChild(btn);
      }

      container.appendChild(li);
    });
  }

  function computeExitCode() {
    const scenario = SCENARIOS[activeScenarioKey];
    if (activeScenarioKey === "missing-base" && activeStep === "before") {
      return 2;
    }
    if (activeMode === "policy") {
      const hasPartial = simState.staged.some((s) =>
        simState.committed.some((c) => c.path === s.path),
      );
      const hasBlockedEnv = simState.local.some((l) =>
        l.path.startsWith(".env"),
      );
      return hasPartial || hasBlockedEnv ? 1 : 0;
    }
    if (activeStep === "before") return scenario.before.exitCheck;
    if (activeStep === "after") return scenario.after.exitCheck;
    return 0;
  }

  function buildCommandString() {
    const baseRef =
      activeScenarioKey === "missing-base" && activeStep === "before"
        ? "origin/release-2"
        : "origin/main";

    switch (activeMode) {
      case "explain":
        return `bloop check --base ${baseRef} --explain`;
      case "md":
        return `bloop check --base ${baseRef} --format md`;
      case "json":
        return `bloop check --base ${baseRef} --json`;
      case "policy":
        return `bloop check --base ${baseRef} --policy .bloop.policy.json`;
      default:
        return `bloop check --base ${baseRef}`;
    }
  }

  function buildTerminalOutput(exitCode) {
    const scenario = SCENARIOS[activeScenarioKey];
    const headShort =
      activeStep === "before" ||
      (activeStep === "custom" && !simState.didCommit)
        ? activeScenarioKey === "partial"
          ? "3ac71d2"
          : activeScenarioKey === "policy"
            ? "8d210f9"
            : "c18e904"
        : scenario.customHead;
    const headFull = headShort + "f8e2b910c4a7d630e1928475a6bcde012";
    const baseFull = scenario.baseSha + "7c22419a8d044e67bb12a9801c34f5678";

    if (exitCode === 2) {
      if (activeMode === "json") {
        return escapeHtml(
          JSON.stringify(
            {
              schema: 1,
              head: headFull,
              base: null,
              complete: false,
              error: "Base reference 'origin/release-2' not found locally.",
              checks: [],
            },
            null,
            2,
          ),
        );
      }
      return [
        `<span class="term-bad">Error (exit 2)</span>  Base reference 'origin/release-2' could not be resolved.`,
        `<span class="term-dim">Analysis incomplete. Bloop never emits an empty diff when base resolution fails.</span>`,
        `<span class="term-key">Next</span>            Run with an existing ref: bloop check --base origin/main`,
      ].join("\n");
    }

    const committedList = simState.committed.map((c) => c.path);
    const stagedOverlap = simState.staged.filter((s) =>
      committedList.includes(s.path),
    );
    const stagedOnly = simState.staged.filter(
      (s) => !committedList.includes(s.path),
    );
    const hasUntrackedEnv = simState.local.some((l) =>
      l.path.startsWith(".env"),
    );

    if (activeMode === "md") {
      const changedText = committedList.length
        ? committedList.join(", ")
        : "(no committed changes vs base)";
      return [
        `<span class="term-key">Scope</span>       origin/main merge base to ${headShort}`,
        `<span class="term-key">Changed</span>     ${escapeHtml(changedText)}`,
        `<span class="term-key">Validation</span>  No test run recorded for ${headShort}`,
        `<span class="term-key">Review</span>      Author question: confirm edge-case behavior on boundary inputs.`,
        ``,
        `<span class="term-dim"># Local-only staged, unstaged, and untracked paths are omitted by default.</span>`,
      ].join("\n");
    }

    if (activeMode === "json") {
      const checks = [];
      stagedOverlap.forEach((f) =>
        checks.push({ id: "scope.overlap", level: "notice", path: f.path }),
      );
      simState.local.forEach((f) => {
        if (f.kind === "untracked" && f.path.includes("test")) {
          checks.push({
            id: "scope.untracked-test",
            level: "warning",
            path: f.path,
          });
        } else if (f.path.startsWith(".env")) {
          checks.push({
            id: "policy.blocked-untracked",
            level: "error",
            path: f.path,
          });
        } else {
          checks.push({ id: `scope.${f.kind}`, level: "info", path: f.path });
        }
      });

      const payload = {
        schema: 1,
        head: headFull,
        base: baseFull,
        complete: true,
        committed: committedList,
        staged: simState.staged.map((s) => s.path),
        checks,
        validation: { state: "unknown" },
      };
      return escapeHtml(JSON.stringify(payload, null, 2));
    }

    if (activeMode === "policy") {
      const lines = [
        `<span class="term-key">Policy</span>       .bloop.policy.json (version 1)`,
        `<span class="term-key">Target</span>       ${headShort} against origin/main`,
        ``,
      ];

      if (stagedOverlap.length > 0) {
        lines.push(
          `<span class="term-bad">FAIL</span>  failOnPartialStaging     ${escapeHtml(stagedOverlap.map((f) => f.path).join(", "))}`,
        );
      } else {
        lines.push(
          `<span class="term-good">PASS</span>  failOnPartialStaging     No split HEAD/index files`,
        );
      }

      if (hasUntrackedEnv) {
        lines.push(
          `<span class="term-bad">FAIL</span>  blockUntrackedPatterns   .env.local matches .env.*`,
        );
      } else {
        lines.push(
          `<span class="term-good">PASS</span>  blockUntrackedPatterns   No blocked local files`,
        );
      }

      const untrackedTests = simState.local.filter(
        (l) => l.kind === "untracked" && l.path.includes("test"),
      );
      if (untrackedTests.length > 0) {
        lines.push(
          `<span class="term-warn">WARN</span>  warnOnUntrackedTests     ${escapeHtml(untrackedTests.map((t) => t.path).join(", "))}`,
        );
      } else {
        lines.push(
          `<span class="term-good">PASS</span>  warnOnUntrackedTests     No untracked test files`,
        );
      }

      lines.push(``);
      lines.push(
        exitCode === 1
          ? `<span class="term-bad">Result</span>  Policy check failed (exit 1)`
          : `<span class="term-good">Result</span>  All policy checks passed (exit 0)`,
      );
      return lines.join("\n");
    }

    // Default "check" or "--explain"
    const lines = [];
    lines.push(
      `<span class="term-key">PR candidate</span>   ${scenario.baseSha}..${headShort}  ${committedList.length} committed file(s)`,
    );
    if (committedList.length) {
      committedList.forEach((p) =>
        lines.push(
          `               <span class="term-good">${escapeHtml(p)}</span>`,
        ),
      );
    }

    if (simState.staged.length) {
      simState.staged.forEach((s, idx) => {
        const prefix =
          idx === 0
            ? `<span class="term-key">Next commit</span>    `
            : `               `;
        const overlapNote = committedList.includes(s.path)
          ? ` <span class="term-warn">(also changed in HEAD)</span>`
          : ` <span class="term-dim">(staged)</span>`;
        lines.push(`${prefix}${escapeHtml(s.path)}${overlapNote}`);
      });
    } else {
      lines.push(
        `<span class="term-key">Next commit</span>    <span class="term-dim">none staged</span>`,
      );
    }

    if (simState.local.length) {
      simState.local.forEach((l, idx) => {
        const prefix =
          idx === 0
            ? `<span class="term-key">Local only</span>     `
            : `               `;
        const cls = l.kind === "untracked" ? "term-warn" : "term-dim";
        lines.push(
          `${prefix}${escapeHtml(l.path)}  <span class="${cls}">${l.kind}</span>`,
        );
      });
    } else {
      lines.push(
        `<span class="term-key">Local only</span>     <span class="term-dim">clean</span>`,
      );
    }

    lines.push(
      `<span class="term-key">Tests</span>          <span class="term-dim">No result recorded for ${headShort}</span>`,
    );

    if (activeMode === "explain") {
      lines.push(``);
      lines.push(`<span class="term-key">Verify with Git</span>`);
      lines.push(
        `  <span class="term-dim">Committed:</span>  git diff --name-status origin/main...HEAD`,
      );
      lines.push(
        `  <span class="term-dim">Staged:</span>     git diff --cached --stat`,
      );
      lines.push(
        `  <span class="term-dim">Porcelain:</span>  git status --porcelain=v2 -z --branch`,
      );
    } else if (stagedOverlap.length > 0) {
      lines.push(
        `<span class="term-key">Next</span>           Inspect git diff --cached -- ${escapeHtml(stagedOverlap[0].path)}`,
      );
    } else if (stagedOnly.length > 0) {
      lines.push(
        `<span class="term-key">Next</span>           Review staged files with bloop commit`,
      );
    } else {
      lines.push(
        `<span class="term-key">Next</span>           Ready to export with bloop check --base origin/main --format md`,
      );
    }

    return lines.join("\n");
  }

  function updatePresetButtons() {
    presetBeforeBtn.setAttribute(
      "aria-pressed",
      String(activeStep === "before"),
    );
    presetAfterBtn.setAttribute("aria-pressed", String(activeStep === "after"));
  }

  function renderPlayground() {
    const scenario = SCENARIOS[activeScenarioKey];
    branchCaption.textContent = scenario.branchCaption;
    repoMeta.textContent =
      activeStep === "after" || simState.didCommit
        ? `HEAD ${scenario.customHead} | merge-base origin/main ${scenario.baseSha}`
        : scenario.repoMeta;

    renderBucket(bucketCommitted, simState.committed, "committed");
    renderBucket(bucketStaged, simState.staged, "staged");
    renderBucket(bucketLocal, simState.local, "local");

    simSummary.textContent =
      activeStep === "custom"
        ? "Custom interactive state: notice how only committing moves staged files into the PR candidate."
        : simState.summary;

    const cmd = buildCommandString();
    simCommand.textContent = `$ ${cmd}`;
    const exitCode = computeExitCode();
    simExitCode.textContent = String(exitCode);
    simOutput.innerHTML = buildTerminalOutput(exitCode);
  }

  // Scenario tab listeners
  document.querySelectorAll("[data-scenario]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeScenarioKey = btn.dataset.scenario;
      activeStep = "before";
      simState = cloneState(SCENARIOS[activeScenarioKey].before);
      document.querySelectorAll("[data-scenario]").forEach((b) => {
        b.setAttribute("aria-selected", String(b === btn));
      });
      updatePresetButtons();
      renderPlayground();
    });
  });

  // Step preset listeners
  [presetBeforeBtn, presetAfterBtn].forEach((btn) => {
    btn.addEventListener("click", () => {
      activeStep = btn.dataset.step;
      simState = cloneState(SCENARIOS[activeScenarioKey][activeStep]);
      updatePresetButtons();
      renderPlayground();
    });
  });

  // Mode tab listeners
  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeMode = btn.dataset.mode;
      document.querySelectorAll("[data-mode]").forEach((b) => {
        b.setAttribute("aria-selected", String(b === btn));
      });
      renderPlayground();
    });
  });

  // Copy command button
  copySimBtn.addEventListener("click", async () => {
    const cmd = buildCommandString();
    try {
      await navigator.clipboard.writeText(cmd);
      copySimBtn.textContent = "Copied";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(simCommand);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      copySimBtn.textContent = "Selected";
    }
    setTimeout(() => {
      copySimBtn.textContent = "Copy";
    }, 1500);
  });

  // Command Documentation Explorer
  const cmdTitle = document.getElementById("cmd-detail-title");
  const cmdDesc = document.getElementById("cmd-detail-desc");
  const cmdExample = document.getElementById("cmd-detail-example");
  const cmdTbody = document.getElementById("cmd-detail-tbody");

  function renderCommandDoc(cmdKey) {
    const doc = COMMAND_DOCS[cmdKey];
    if (!doc) return;
    cmdTitle.textContent = doc.title;
    cmdDesc.textContent = doc.desc;
    cmdExample.textContent = doc.example;
    cmdTbody.innerHTML = "";
    doc.rows.forEach(([flag, detail]) => {
      const tr = document.createElement("tr");
      const td1 = document.createElement("td");
      td1.textContent = flag;
      const td2 = document.createElement("td");
      td2.textContent = detail;
      tr.appendChild(td1);
      tr.appendChild(td2);
      cmdTbody.appendChild(tr);
    });
  }

  document.querySelectorAll("[data-cmd]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.cmd;
      document.querySelectorAll("[data-cmd]").forEach((b) => {
        b.setAttribute("aria-selected", String(b === btn));
      });
      renderCommandDoc(key);
    });
  });

  // Mobile Menu Toggle & Scroll Header State
  navToggle.addEventListener("click", () => {
    const next = !siteNav.classList.contains("is-open");
    siteNav.classList.toggle("is-open", next);
    navToggle.setAttribute("aria-expanded", String(next));
  });

  siteNav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      siteNav.classList.remove("is-open");
      navToggle.setAttribute("aria-expanded", "false");
    });
  });

  window.addEventListener(
    "scroll",
    () => {
      header.classList.toggle("is-scrolled", window.scrollY > 12);
    },
    { passive: true },
  );

  // Initial Render
  renderPlayground();
  renderCommandDoc("check");
})();
