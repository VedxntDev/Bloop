# Bloop Git

Check what a reviewer can see before pushing. This source beta compares a local branch with a merge base and shows what remains staged, unstaged or untracked.

## Build

Use Git and Bun 1.3.14. From the project root run

```sh
bun install --frozen-lockfile
bun run verify
./dist/bloop status --explain
```

The build writes a standalone executable and SHA256SUMS in dist. Use the absolute path to that binary from another checkout. No global install is required. Removing the binary uninstalls this beta. A previous bloop alias may still point at an older checkout.

Open [the interactive website](site/index.html) directly. All examples in the playground are simulations. The separate [team report](site/report.html) reads local JSON reports in memory and has no remote backend.

## Daily use

```sh
bloop
bloop check --base origin/main --explain
bloop check --base origin/main --policy examples/policy.json --json
bloop check --base origin/main --format md
bloop pr origin/main --save
bloop changelog v1.0.0..HEAD --save
bloop menu
```

- Bare invocation falls back to local status when origin/HEAD is absent. Explicit check and pr require a base or cached origin/HEAD. No fetch, push or test execution. Cached upstream counts can be stale. The committed comparison lists both endpoints of a rename. Staged and unstaged changes are measured separately.
- Status and check expose local paths. Keep JSON private. Markdown exports only committed scope. The pr command also appends a recognized committed PR template. Review templates before sharing. Save explicitly prompts before writing in the current directory.
- Stage selected changes yourself with Git. The interactive commit command previews the existing index, allows editing and asks for approval. Standard Git hooks still run. Branch deletion uses Git's non-force mode.
- Only commit --ai can request a title from OpenRouter. Export OPENROUTER_API_KEY in your shell and optionally OPENROUTER_DEFAULT_MODEL. Review the exact proposed body before approval. Filename filtering is heuristic. The binary disables Bun dotenv and bunfig autoload. Source execution can inherit Bun project configuration. Use trusted checkouts.
- Git output is bounded at 32 MiB per invocation with a 30-second timeout. Unsupported encodings, missing history and ambiguous refs fail closed. Git snapshots can change after inspection. The tool provides no proof of test success or live remote state.

## Policy and automation

Use [the versioned sample](examples/policy.json) and [agent instructions](examples/agent.md). Run from the repository root or pass absolute paths. Rules never execute commands. Unknown keys fail validation.

- Exit 0 means inspection complete without violations. Exit 1 indicates conflicts or policy failure. Exit 2 indicates incomplete analysis or invalid inputs.
- requireBase and requireExplicitBase distinguish a resolved base from an explicit argument. rejectBehind checks cached upstream counts only. requireClean covers staged, unstaged and untracked paths.
- rejectPartial covers index plus working tree. rejectOverlap covers committed plus staged paths. failOnPartialStaging combines both. warnOnUntrackedTests and rejectUntrackedTests use filename heuristics. blockUntrackedPatterns matches basenames with globs. blockedPrefixes checks committed paths. maxFiles bounds committed path count.
- CI uses full history and checks the PR comparison. CI cannot see files left on the author's machine. The local report skips byte-identical files and displays the policy ID, commit and self-reported local command outcome.

## Check a committed revision

Run these commands in a trusted Git worktree with the compiled binary on PATH. The agent command returns the same local snapshot as check --json. A path prefix filters terminal display only. It does not narrow policy evaluation or JSON.

```sh
bloop doctor
bloop status --verbose
bloop check --base origin/main --path packages/api/
bloop diff --staged
bloop verify --timeout 90 -- node --test
bloop agent --base origin/main
```

Verify executes the supplied program in a disposable local clone of HEAD with a restricted inherited environment. It is **not a sandbox**. Commands can access your network and files. No dependencies are installed automatically. Choose a command that runs from a fresh checkout. A nonzero command exit means failure, including missing project dependencies. A setup failure, timeout, interruption or changed tracked input produces incomplete evidence. Default timeout is 300 seconds.

The last result for each checkout and revision is stored under ~/.bloop/runs. Reports use it for 24 hours only when commit and tree match. The record contains the executable basename, revision, tree, platform, timestamp, duration and exit outcome. It omits arguments, environment values and output. Successful execution does not establish test coverage. Results never certify uncommitted edits. CI independently checks out and runs on the PR head.

Use `bloop init --hook` to preview and approve an advisory pre-push hook and `bloop init --hook --remove` to remove it. Requires bloop on PATH. It respects existing hooks and custom hook directories, inspects pushed refs and never blocks a push on a policy result.

blockStagedPatterns and blockCommittedPatterns extend basename checks to new scopes. allowPaths is an exact relative-path exception to the three basename rules only. testPatterns adds custom test filename globs. Filename rules cannot establish absence of secrets. Unavailable tracking counts are null. A required comparison with missing tracking information exits 2.

Run `bun scripts/benchmark.ts` after building to time a disposable 10,000-file repository. See the omitted-helper test in tests/check.test.ts for a reproducible clean-checkout example.

## Package website downloads

Run `bun run build:site` from the repository root. Vercel runs this command and serves `site/`. Only a source archive is distributed. Local macOS builds are ad-hoc signed and checked before checksumming. This is not a notarized publisher release.
