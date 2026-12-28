const input = document.querySelector("#files");
const rows = document.querySelector("tbody");
const summary = document.querySelector("#summary");
input.addEventListener("change", async () => {
  input.disabled = true;
  rows.replaceChildren();
  const files = Array.from(input.files);
  const seen = new Set();
  let duplicates = 0;
  let blocked = 0,
    incomplete = 0;
  try {
    for (const file of files) {
      const row = rows.insertRow();
      row.insertCell().textContent = String(rows.rows.length);
      try {
        if (file.size > 8388608) throw Error("Over 8 MiB");
        const raw = await file.arrayBuffer();
        const key = Array.from(
          new Uint8Array(await crypto.subtle.digest("SHA-256", raw)),
        ).join(",");
        const s = JSON.parse(new TextDecoder().decode(raw));
        if (
          s.schema !== 1 ||
          s.complete !== true ||
          !s.base ||
          ![s.committed, s.staged, s.violations].every(Array.isArray)
        )
          throw Error("Incomplete");
        if (seen.has(key)) {
          duplicates++;
          row.remove();
          continue;
        }
        seen.add(key);
        if (s.violations.length) blocked++;
        for (const v of [
          String(s.head || "unknown").slice(0, 10),
          String(s.policyId || "none").slice(0, 10),
          String(s.validation?.state || "unknown"),
          s.violations.length ? "Blocked" : "No violations",
          s.committed.length,
          s.staged.length,
          s.violations.length,
        ])
          row.insertCell().textContent = String(v);
      } catch {
        incomplete++;
        row.insertCell().textContent = "Incomplete or invalid";
      }
    }
    summary.textContent =
      files.length +
      " files · " +
      duplicates +
      " duplicates · " +
      blocked +
      " blocked · " +
      incomplete +
      " incomplete, invalid or over 8 MiB";
  } finally {
    input.disabled = false;
  }
});
