const input = document.querySelector("#files");
const rows = document.querySelector("tbody");
const summary = document.querySelector("#summary");
input.addEventListener("change", async () => {
  input.disabled = true;
  rows.replaceChildren();
  const files = Array.from(input.files);
  let blocked = 0,
    incomplete = 0;
  try {
    for (const file of files) {
      const row = rows.insertRow();
      row.insertCell().textContent = String(rows.rows.length);
      try {
        if (file.size > 8388608) throw Error("Over 8 MiB");
        const s = JSON.parse(await file.text());
        if (
          s.schema !== 1 ||
          s.complete !== true ||
          !s.base ||
          ![s.committed, s.staged, s.violations].every(Array.isArray)
        )
          throw Error("Incomplete");
        if (s.violations.length) blocked++;
        for (const v of [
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
      " reports · " +
      blocked +
      " blocked · " +
      incomplete +
      " incomplete, invalid or over 8 MiB";
  } finally {
    input.disabled = false;
  }
});
