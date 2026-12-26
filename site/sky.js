(() => {
  const $ = (id) => document.getElementById(id);
  const os = $("platform"),
    copy = $("copy-start"),
    link = $("download"),
    guide = $("guide");
  const platforms = {
    mac: [
      "Download for Mac",
      "Unzip in Downloads. Run this inside your Git repo.",
      "~/Downloads/bloop-mac/bloop status",
    ],
    source: [
      "Get source",
      "Unzip and open bloop-source. Build with Bun and Git.",
      "bun install --frozen-lockfile && bun run build",
    ],
    windows: [
      "Get source",
      "Unzip and open bloop-source in PowerShell. Requires Bun and Git.",
      "bun install --frozen-lockfile; if ($?) { bun run build }",
    ],
  };
  function setup() {
    const [title, hint, cmd] = platforms[os.value];
    link.href =
      os.value === "mac"
        ? "downloads/bloop-mac.zip"
        : "downloads/bloop-source.zip";
    link.querySelector("span").textContent = title;
    guide.textContent = hint;
    copy.querySelector("code").textContent = cmd;
    copy.setAttribute("aria-label", "Copy command: " + cmd);
    $("notice").textContent = "";
  }
  os.addEventListener("change", setup);
  if (/Win/.test(navigator.platform)) os.value = "windows";
  else if (
    /Linux/.test(navigator.platform) &&
    !navigator.userAgent.includes("Android")
  )
    os.value = "source";
  setup();
  let timer;
  copy.onclick = async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(
        copy.querySelector("code").textContent,
      );
      $("notice").textContent = "Command copied";
    } catch {
      const r = document.createRange();
      r.selectNodeContents(copy.querySelector("code"));
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
      $("notice").textContent = "Selected. Press Ctrl+C or ⌘C.";
    }
    timer = setTimeout(() => ($("notice").textContent = ""), 2800);
  };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const canvas = $("sky"),
    ctx = canvas.getContext("2d"),
    motion = $("motion");
  let w,
    h,
    stars,
    layers,
    frame,
    last = 0,
    t = 0,
    paused = reduced.matches,
    visible = true,
    pan = 0,
    target = 0,
    seed;
  function rnd() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function hill(layer) {
    const c = document.createElement("canvas");
    c.width = w + 32;
    c.height = h;
    const p = c.getContext("2d"),
      colors = ["#347cee", "#2056cc", "#13368d", "#0c2058", "#060d20"];
    const nodes = Array.from({ length: Math.ceil(c.width / 26) + 2 }, () =>
      rnd(),
    );
    for (let x = 0; x < c.width; x++) {
      const d = Math.abs((x - 16) / w - 0.5) * 2;
      const f = x / 26,
        i = Math.floor(f);
      const noise = nodes[i] * (1 - f + i) + nodes[i + 1] * (f - i);
      const y = Math.floor(
        h *
          (0.81 +
            layer * 0.045 -
            d ** 2 * (w < 320 ? 0.12 : 0.34 - layer * 0.045) -
            noise * 0.095) +
          Math.sin(x * 0.3) * 1.2 +
          rnd() * 2,
      );
      p.fillStyle = colors[layer];
      p.fillRect(x, y, 1, h);
      if (layer < 3 && rnd() < 0.65) {
        p.fillStyle = "#8bdeff55";
        p.fillRect(x, y, 1, 1 + Math.floor(rnd() * 3));
      }
      if (layer > 1 && rnd() < 0.21) {
        p.fillStyle = colors[layer];
        const size = Math.floor(
          (3 + rnd() * 11) * (layer - 1) * (0.35 + d * 0.75),
        );
        for (let j = 0; j < size; j++) {
          const r = Math.floor(j * (0.085 + (j % 6) * 0.018));
          p.fillRect(x - r, y - size + j, 2 * r + 1, 2);
        }
      }
    }
    return c;
  }
  function resize() {
    seed = 78;
    w = canvas.width = Math.ceil(
      canvas.clientWidth / (innerWidth < 680 ? 2 : 3),
    );
    h = canvas.height = Math.ceil(
      canvas.clientHeight / (innerWidth < 680 ? 2 : 3),
    );
    stars = Array.from({ length: w * 0.52 }, () => [
      rnd() * w,
      rnd() * h * 0.84,
      rnd() * 6,
    ]);
    layers = Array.from({ length: 5 }, (_, i) => hill(i));
    draw();
  }
  function draw() {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    ["#060d20", "#0a1737", "#102e75", "#136afa", "#70dcff", "#060d20"].forEach(
      (c, i) => sky.addColorStop([0, 0.3, 0.54, 0.71, 0.83, 1][i], c),
    );
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    const shade = ctx.createRadialGradient(
      w / 2,
      h * 0.43,
      0,
      w / 2,
      h * 0.43,
      w * 0.46,
    );
    shade.addColorStop(0, "#060d20ee");
    shade.addColorStop(1, "#060d2000");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
    for (const [x, y, a] of stars) {
      const k = Math.sin(t * 2 + a * 13) * 0.34 + 0.61;
      ctx.globalAlpha = k * (Math.abs(x / w - 0.5) < 0.24 ? 0.3 : 1);
      ctx.fillStyle = "#a6eaff";
      const u = Math.floor(x + pan * 2),
        v = Math.floor(y);
      ctx.fillRect(u, v, 1, 1);
      if (a > 5.55 && k > 0.68) {
        ctx.fillRect(u - 1, v, 3, 1);
        ctx.fillRect(u, v - 1, 1, 3);
      }
    }
    ctx.globalAlpha = 1;
    for (let n = 0; n < 3; n++) {
      const f = ((t * 0.29 + n * 0.34 + 0.11) % 1) * 3;
      if (f > 1) continue;
      for (let j = 0; j < 26; j++) {
        ctx.fillStyle =
          "rgba(161,225,255," + (1 - j / 26) * Math.sin(f * Math.PI) + ")";
        ctx.fillRect(
          Math.floor(w * [0.24, 0.96, 0.81][n] - f * 72 + j),
          Math.floor(h * [0.2, 0.1, 0.32][n] + f * 44 - j * 0.6),
          2,
          1,
        );
      }
    }
    layers.forEach((c, i) =>
      ctx.drawImage(c, Math.round(-16 + pan * (i + 1) * 2), 0),
    );
  }
  function animate(now) {
    if (now - last >= 33) {
      t += Math.min(now - last, 80) / 1000;
      last = now;
      pan += (target - pan) * 0.085;
      draw();
    }
    frame = requestAnimationFrame(animate);
  }
  function sync() {
    cancelAnimationFrame(frame);
    motion.textContent = paused ? "▶" : "Ⅱ";
    motion.title = paused ? "Play animation" : "Pause animation";
    motion.setAttribute("aria-label", motion.title);
    if (!paused && visible && !document.hidden)
      frame = requestAnimationFrame(animate);
  }
  motion.onclick = () => {
    paused = !paused;
    sync();
  };
  reduced.onchange = () => {
    paused = reduced.matches;
    sync();
  };
  document.addEventListener("visibilitychange", sync);
  canvas.parentElement.onpointermove = (e) => {
    target = (e.clientX / innerWidth) * 2 - 1;
  };
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    sync();
  }).observe(canvas);
  const observer = new IntersectionObserver((entries) =>
    entries.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add("appeared");
        observer.unobserve(e.target);
      }
    }),
  );
  document
    .querySelectorAll(".content-section,.scope-architecture,.install-step")
    .forEach((s) => observer.observe(s));
  const stage = $("playground");
  stage.addEventListener(
    "click",
    (event) => {
      if (reduced.matches || !event.target.matches(".file-action")) return;
      const row = event.target.closest(".file-row"),
        path = row.querySelector(".file-path").textContent;
      const from = row.getBoundingClientRect();
      requestAnimationFrame(() => {
        const candidate = Array.from(stage.querySelectorAll(".file-path")).find(
          (el) => el.textContent === path,
        );
        if (!candidate) return;
        const end = candidate.closest(".file-row"),
          to = end.getBoundingClientRect();
        end.animate(
          [
            {
              transform: "translateY(" + (from.top - to.top) + "px)",
              background: "#195de1",
              opacity: 0.7,
            },
            { transform: "translateY(0)", background: "#1857a0", opacity: 1 },
            { background: "transparent" },
          ],
          { duration: 480, easing: "cubic-bezier(.22,1,.36,1)" },
        );
      });
    },
    true,
  );
  const output = $("sim-output");
  if (output)
    new MutationObserver(() => {
      if (!reduced.matches)
        output.animate(
          [
            { opacity: 0.45, transform: "translateY(6px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 200 },
        );
    }).observe(output, { childList: true });
  resize();
  sync();
})();
