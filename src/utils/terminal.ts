import { marked } from "marked";
import { markedTerminal } from "marked-terminal";
import chalk from "chalk";
import figlet from "figlet";

let ready = false;

function ensureMarked(): void {
  if (ready) return;
  const w = Math.max(40, Math.min(process.stdout.columns || 80, 100));
  
  // Configure marked to use the terminal renderer
  // @ts-ignore
  marked.use(markedTerminal({
    width: w,
    reflowText: true,
  }));
  ready = true;
}

export function renderMarkdown(source: string): string {
  try {
    ensureMarked();
    return (marked.parse(source.trimEnd()) as string).trimEnd();
  } catch (err) {
    // Fallback if marked fails
    return source;
  }
}

export function printBanner(): void {
  try {
    const ascii = figlet.textSync("Bloop", { font: "ANSI Shadow" });
    const textLines = ascii.split("\n");
    
    // We render a beautiful shadow effect (yellow face, purple shadow)
    const FACE = chalk.hex("#5bc0be").bold;
    const SHADOW = chalk.hex("#1c2541");
    
    console.log();
    for (const line of textLines) {
      if (line.trim()) {
        console.log(FACE(line));
      }
    }
    console.log(chalk.cyan("  🤖 Your Intelligent AI Git Helper"));
    console.log();
  } catch {
    console.log(chalk.bold.cyan("\n--- Bloop AI Git Helper ---\n"));
  }
}

export const logger = {
  info: (msg: string) => console.log(chalk.blue("ℹ ") + msg),
  success: (msg: string) => console.log(chalk.green("✔ ") + chalk.bold(msg)),
  warn: (msg: string) => console.log(chalk.yellow("⚠ ") + chalk.bold(msg)),
  error: (msg: string) => console.log(chalk.red("✖ ") + chalk.bold(msg)),
  dim: (msg: string) => console.log(chalk.dim(msg)),
};
