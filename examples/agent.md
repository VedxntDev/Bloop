# Before reporting a Git change complete

1. Identify the intended base ref with the author or repository instructions.
2. Run `bloop check --base <ref> --json` in the worktree, adding an explicitly selected `--policy <file>` if provided.
3. Exit 2 or incomplete JSON means stop and report missing evidence. Never substitute another base silently.
4. Exit 1 means summarize the violations and ask the author how to handle unrelated changes.
5. Compare committed, staged, untracked and unstaged lists to the requested change. Call out partial and overlapping paths.
6. Do not stage, commit, discard, fetch or push changes on the strength of this check.
7. Report test commands, results, scope and revision separately. This check does not run tests.
8. For a shareable summary run `bloop check --base <ref> --format md`. Keep raw JSON private.
