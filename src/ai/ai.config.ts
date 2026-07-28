import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import fs from "node:fs";
import path from "node:path";

function loadEnv() {
  // Simple loader for .env files since we might run from different directories
  const pathsToTry = [
    path.join(process.cwd(), ".env"),
    path.join(import.meta.dir, "../../../.env"), // Parent of Bloop
    path.join(import.meta.dir, "../../.env"),    // Bloop directory
  ];

  for (const envPath of pathsToTry) {
    if (fs.existsSync(envPath)) {
      try {
        const content = fs.readFileSync(envPath, "utf8");
        for (const line of content.split("\n")) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith("#")) continue;
          const index = trimmed.indexOf("=");
          if (index > 0) {
            const key = trimmed.slice(0, index).trim();
            let val = trimmed.slice(index + 1).trim();
            // Remove surrounding quotes if any
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
              val = val.slice(1, -1);
            }
            if (!process.env[key]) {
              process.env[key] = val;
            }
          }
        }
      } catch (err) {
        // Ignore errors reading file
      }
    }
  }
}

export function getAgentModel() {
  loadEnv();
  
  if (!process.env.OPENROUTER_API_KEY) {
    throw new Error(
      "OPENROUTER_API_KEY environment variable is not set.\n" +
      "Please set it in your environment or in a .env file."
    );
  }
  
  const provider = createOpenRouter({
    apiKey: process.env.OPENROUTER_API_KEY,
  });

  const modelId = process.env.OPENROUTER_DEFAULT_MODEL || "google/gemini-2.5-flash";

  return provider(modelId);
}
