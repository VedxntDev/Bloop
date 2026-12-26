import {
  existsSync,
  lstatSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { confirm, isCancel } from "@clack/prompts";
export async function save(
  file: "PR_DESCRIPTION.md" | "CHANGELOG.md",
  content: string,
) {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw Error("Saving requires an interactive terminal");
  const read = () => {
    if (!existsSync(file)) return null;
    if (!lstatSync(file).isFile()) throw Error("Expected regular file");
    return readFileSync(file, "utf8");
  };
  const previous = read();
  const prepend = file === "CHANGELOG.md";
  if (prepend && previous?.split("\n").includes(content.split("\n")[0]!))
    throw Error("Release already present");
  const ok = await confirm({
    message:
      (previous === null ? "Create " : prepend ? "Prepend to " : "Replace ") +
      file +
      "?",
    initialValue: false,
  });
  if (isCancel(ok) || !ok) return;
  const tmp = file + "." + randomUUID();
  writeFileSync(
    tmp,
    content + "\n" + (prepend && previous ? "\n" + previous : ""),
    { flag: "wx", mode: 0o600 },
  );
  try {
    if (read() !== previous) throw Error("File changed. Retry.");
    renameSync(tmp, file);
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp);
  }
}
