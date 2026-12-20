
"use strict";

(() => {
  /* ---------- CONSTANTS ---------- */
  const STORE_KEY = "spendsense:v1";
  const PAGE_SIZE = 30;

  const CATEGORIES = {
    expense: [
      ["Food", "🍔"], ["Transport", "🚌"], ["Fuel", "⛽"], ["Shopping", "🛍️"],
      ["Bills", "💡"], ["Rent", "🏠"], ["Entertainment", "🎬"], ["Health", "💊"],
      ["Education", "📚"], ["Travel", "✈️"], ["Other", "📦"]
    ],
    income: [
      ["Salary", "💼"], ["Pocket Money", "💵"], ["Freelance", "💻"],
      ["Gift", "🎁"], ["Other", "✨"]
    ]
  };

  const METHODS = ["UPI", "Cash", "Card", "Bank"];

  /* Racing red + royal blue palette */
  const COLORS = [
    "#e63950", "#477bb8", "#ff6478", "#6b9bd2",
    "#b72b43", "#315f99", "#f08a9a", "#82a9d5",
    "#92263b", "#244b7c", "#a1a1aa"
  ];

  const INCOME_COLOR = "#477bb8";
  const EXPENSE_COLOR = "#e63950";
  const TEXT_COLOR = "#a1a1aa";
  const GRID_COLOR = "rgba(255,255,255,.09)";

  const $ = (id) => document.getElementById(id);

  /* ---------- HELPERS ---------- */
  const pad = (n) => String(n).padStart(2, "0");
  const monthKeyOf = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1);

  const todayStr = () => {
    const d = new Date();
    return monthKeyOf(d) + "-" + pad(d.getDate());
  };

  const round2 = (n) =>
    Math.round((n + Number.EPSILON) * 100) / 100;

  const money = (() => {
    const f = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2
    });
    return (n) => f.format(round2(n));
  })();

  const compact = (() => {
    const f = new Intl.NumberFormat("en-IN", {
      notation: "compact",
      maximumFractionDigits: 1
    });
    return (n) => f.format(n);
  })();

  function uid() {
    if (window.crypto && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }

    return "id-" + Date.now().toString(36) + "-" +
      Math.random().toString(36).slice(2, 10);
  }

  function validDate(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      return false;
    }

    const [y, m, d] = s.split("-").map(Number);
    const dt = new Date(y, m - 1, d);

    return dt.getFullYear() === y &&
      dt.getMonth() === m - 1 &&
      dt.getDate() === d;
  }

  function shiftMonth(key, delta) {
    const [y, m] = key.split("-").map(Number);
    return monthKeyOf(new Date(y, m - 1 + delta, 1));
  }

  function monthLabel(key) {
    const [y, m] = key.split("-").map(Number);

    return new Date(y, m - 1, 1).toLocaleString("en-IN", {
      month: "long",
      year: "numeric"
    });
  }

  function shortMonth(key) {
    const [y, m] = key.split("-").map(Number);

    return new Date(y, m - 1, 1).toLocaleString("en-IN", {
      month: "short"
    });
  }

  function prettyDate(s) {
    const [y, m, d] = s.split("-").map(Number);

    return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric"
    });
  }

  const iconOf = (type, name) => {
    const hit = CATEGORIES[type].find((c) => c[0] === name);
    return hit ? hit[1] : "📦";
  };

  /* ---------- DATA ---------- */
  function cleanTx(t) {
    if (!t || typeof t !== "object") return null;

    const type =
      t.type === "income" ? "income" :
      t.type === "expense" ? "expense" : null;

    const amount = round2(Number(t.amount));

    if (!type || !Number.isFinite(amount) ||
        amount <= 0 || amount > 1e9) return null;

    if (!validDate(t.date)) return null;

    const names = CATEGORIES[type].map((c) => c[0]);
    const category = names.includes(t.category) ? t.category : "Other";
    const method = METHODS.includes(t.method) ? t.method : "UPI";
    const note = typeof t.note === "string"
      ? t.note.trim().slice(0, 120)
      : "";

    const id = typeof t.id === "string" &&
      t.id.length > 0 &&
      t.id.length <= 64
      ? t.id
      : uid();

    return { id, type, amount, category, date: t.date, method, note };
  }

  function cleanState(data) {
    const out = { tx: [], budgets: {} };

    if (!data || typeof data !== "object") return out;

    const seen = new Set();

    (Array.isArray(data.tx) ? data.tx : []).forEach((raw) => {
      const tx = cleanTx(raw);

      if (tx && !seen.has(tx.id)) {
        seen.add(tx.id);
        out.tx.push(tx);
      }
    });

    const names = CATEGORIES.expense.map((c) => c[0]);

    if (data.budgets && typeof data.budgets === "object") {
      names.forEach((name) => {
        const value = round2(Number(data.budgets[name]));

        if (Number.isFinite(value) &&
            value > 0 &&
            value <= 1e9) {
          out.budgets[name] = value;
        }
      });
    }

    return out;
  }

  function load() {
    let raw = null;

    try {
      raw = localStorage.getItem(STORE_KEY);

      if (!raw) return { tx: [], budgets: {} };

      return cleanState(JSON.parse(raw));
    } catch (error) {
      try {
        if (raw) {
          localStorage.setItem(STORE_KEY + ":corrupt", raw);
        }
      } catch {}

      return { tx: [], budgets: {} };
    }
  }

  let state = load();

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      toast("Could not save: browser storage is full or blocked.");
      return false;
    }
  }

  /* ---------- VIEW STATE ---------- */
  let viewMonth = monthKeyOf(new Date());

  let filters = {
    q: "",
    type: "all",
    category: "all",
    sort: "new",
    all: false
  };

  let shown = PAGE_SIZE;
  let editingId = null;
  let lastDeleted = null;
  let toastTimer = null;

  let chartMode = "bar";

  /* ---------- CALCULATIONS ---------- */
  function sums(list) {
    let income = 0;
    let expense = 0;

    list.forEach((t) => {
      if (t.type === "income") income += t.amount;
      else expense += t.amount;
    });

    return {
      income: round2(income),
      expense: round2(expense),
      net: round2(income - expense)
    };
  }

  const inMonth = (key) =>
    state.tx.filter((t) => t.date.startsWith(key));

  function spendByCategory(key) {
    const map = new Map();

    inMonth(key).forEach((t) => {
      if (t.type !== "expense") return;

      map.set(
        t.category,
        round2((map.get(t.category) || 0) + t.amount)
      );
    });

    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }

  /* ---------- SUMMARY ---------- */
  function renderSummary() {
    const month = sums(inMonth(viewMonth));
    const all = sums(state.tx);
    const prev = sums(inMonth(shiftMonth(viewMonth, -1)));

    $("month-label").textContent = monthLabel(viewMonth);

    const balance = $("sum-balance");

    balance.textContent = money(all.net);
    balance.classList.toggle("bad", all.net < 0);
    balance.classList.toggle("good", all.net > 0);

    $("sum-income").textContent = money(month.income);
    $("sum-expense").textContent = money(month.expense);

    const note = $("sum-expense-note");

    if (prev.expense > 0) {
      const change =
        ((month.expense - prev.expense) / prev.expense) * 100;

      const arrow =
        change > 0 ? "▲" :
        change < 0 ? "▼" : "•";

      note.textContent =
        arrow + " " + Math.abs(change).toFixed(0) +
        "% vs last month";
    } else {
      note.textContent = "This month";
    }

    $("sum-rate").textContent = month.income > 0
      ? Math.max(
          -999,
          Math.min(100, (month.net / month.income) * 100)
        ).toFixed(0) + "%"
      : "—";
  }

  /* ---------- CHART CANVAS ---------- */
  function prepCanvas(canvas, width, height) {
    const ratio = window.devicePixelRatio || 1;

    canvas.width = Math.max(1, Math.floor(width * ratio));
    canvas.height = Math.max(1, Math.floor(height * ratio));

    canvas.style.height = height + "px";

    const ctx = canvas.getContext && canvas.getContext("2d");

    if (!ctx) return null;

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);

    return ctx;
  }

  /* ---------- CHART MODE SWITCH ---------- */
  function setupChartModeToggle() {
    const canvas = $("bars");

    if (!canvas || !canvas.parentElement) return;
    if ($("chart-mode-switch")) return;

    const controls = document.createElement("div");
    controls.id = "chart-mode-switch";

    Object.assign(controls.style, {
      display: "flex",
      alignItems: "center",
      justifyContent: "flex-end",
      gap: "8px",
      margin: "0 0 14px",
      width: "100%",
      boxSizing: "border-box"
    });

    const makeButton = (mode, label) => {
      const button = document.createElement("button");

      button.type = "button";
      button.textContent = label;
      button.dataset.mode = mode;
      button.setAttribute(
        "aria-pressed",
        String(chartMode === mode)
      );

      Object.assign(button.style, {
        border: "1px solid rgba(71,123,184,.35)",
        borderRadius: "9px",
        padding: "8px 15px",
        fontFamily: "inherit",
        fontSize: "12px",
        fontWeight: "700",
        letterSpacing: ".5px",
        cursor: "pointer",
        transition: "all .2s ease",
        background: chartMode === mode
          ? "linear-gradient(135deg, #b72b43, #315f99)"
          : "rgba(255,255,255,.04)",
        color: chartMode === mode ? "#ffffff" : "#a1a1aa",
        boxShadow: chartMode === mode
          ? "0 4px 18px rgba(211,34,64,.2)"
          : "none"
      });

      button.addEventListener("click", () => {
        chartMode = mode;
        updateChartModeToggle();
        renderBars();
      });

      return button;
    };

    controls.append(
      makeButton("bar", "▥ Bars"),
      makeButton("area", "⌁ Area")
    );

    canvas.parentElement.insertBefore(controls, canvas);
  }

  function updateChartModeToggle() {
    const controls = $("chart-mode-switch");

    if (!controls) return;

    controls.querySelectorAll("button").forEach((button) => {
      const active = button.dataset.mode === chartMode;

      button.setAttribute("aria-pressed", String(active));

      button.style.background = active
        ? "linear-gradient(135deg, #b72b43, #315f99)"
        : "rgba(255,255,255,.04)";

      button.style.color = active ? "#ffffff" : "#a1a1aa";

      button.style.borderColor = active
        ? "rgba(211,34,64,.65)"
        : "rgba(71,123,184,.35)";

      button.style.boxShadow = active
        ? "0 4px 18px rgba(211,34,64,.2)"
        : "none";
    });
  }

  /* ---------- DONUT CHART ---------- */
  function renderDonut() {
    const canvas = $("donut");
    const legend = $("donut-legend");

    if (!canvas || !legend || !canvas.parentElement) return;

    legend.replaceChildren();

    const parts = spendByCategory(viewMonth);
    const total = parts.reduce((a, p) => a + p[1], 0);

    const size = Math.min(
      canvas.parentElement.clientWidth * 0.5 || 220,
      240
    ) || 220;

    canvas.style.width = size + "px";

    const ctx = prepCanvas(canvas, size, size);

    if (ctx) {
      const cx = size / 2;
      const r = size * 0.4;
      const w = size * 0.15;

      if (!total) {
        ctx.beginPath();
        ctx.arc(cx, cx, r, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255,255,255,.12)";
        ctx.lineWidth = w;
        ctx.stroke();
      } else {
        let start = -Math.PI / 2;

        parts.forEach(([, value], index) => {
          const angle = (value / total) * Math.PI * 2;

          ctx.beginPath();

          ctx.arc(
            cx,
            cx,
            r,
            start,
            start + Math.max(0.001, angle - 0.025)
          );

          ctx.strokeStyle = COLORS[index % COLORS.length];
          ctx.lineWidth = w;
          ctx.lineCap = "round";
          ctx.stroke();

          start += angle;
        });
      }

      ctx.fillStyle = "#f5f5f5";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font =
        "700 " + Math.round(size * 0.085) +
        "px Rajdhani, sans-serif";

      ctx.fillText(
        total ? "₹" + compact(total) : "No spend",
        cx,
        cx - size * 0.02
      );

      ctx.fillStyle = "#a1a1aa";
      ctx.font =
        "500 " + Math.round(size * 0.06) +
        "px Rajdhani, sans-serif";

      ctx.fillText("this month", cx, cx + size * 0.08);
    }

    if (!parts.length) {
      const li = document.createElement("li");

      li.className = "muted";
      li.textContent = "Add an expense to see the breakdown.";

      legend.append(li);
      return;
    }

    parts.forEach(([name, value], index) => {
      const li = document.createElement("li");

      const dot = document.createElement("i");
      dot.className = "dot";
      dot.style.background = COLORS[index % COLORS.length];

      const label = document.createElement("span");
      label.textContent = iconOf("expense", name) + " " + name;

      const amount = document.createElement("b");

      amount.textContent =
        money(value) + " · " +
        ((value / total) * 100).toFixed(0) + "%";

      li.append(dot, label, amount);
      legend.append(li);
    });
  }

  /* ---------- CHART HELPERS ---------- */
  function roundRect(ctx, x, y, w, h, r) {
    if (h <= 0 || w <= 0) return;

    const radius = Math.min(r, w / 2, h);

    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  }

  function contentWidth(el) {
    const cs = getComputedStyle(el);

    return el.clientWidth -
      (parseFloat(cs.paddingLeft) || 0) -
      (parseFloat(cs.paddingRight) || 0);
  }

  function drawGrid(ctx, width, left, top, plotH, max) {
    ctx.font = "500 11px Rajdhani, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";

    for (let g = 0; g <= 4; g++) {
      const y = top + plotH - (plotH * g) / 4;

      ctx.strokeStyle = GRID_COLOR;
      ctx.lineWidth = 1;

      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(width - 8, y);
      ctx.stroke();

      ctx.fillStyle = TEXT_COLOR;

      ctx.fillText(
        g === 0 ? "0" : compact((max * g) / 4),
        left - 8,
        y
      );
    }
  }

  function drawSmoothCurve(ctx, points) {
    if (!points.length) return;

    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);

    for (let i = 0; i < points.length - 1; i++) {
      const current = points[i];
      const next = points[i + 1];

      const midX = (current.x + next.x) / 2;

      ctx.bezierCurveTo(
        midX, current.y,
        midX, next.y,
        next.x, next.y
      );
    }
  }

  function drawAreaSeries(ctx, points, baseline, color) {
    if (!points.length) return;

    ctx.save();

    drawSmoothCurve(ctx, points);

    ctx.lineTo(points[points.length - 1].x, baseline);
    ctx.lineTo(points[0].x, baseline);
    ctx.closePath();

    const gradient = ctx.createLinearGradient(0, 12, 0, baseline);

    gradient.addColorStop(
      0,
      color === INCOME_COLOR
        ? "rgba(71,123,184,.38)"
        : "rgba(230,57,80,.38)"
    );

    gradient.addColorStop(1, "rgba(10,10,20,.015)");

    ctx.fillStyle = gradient;
    ctx.fill();

    drawSmoothCurve(ctx, points);

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.stroke();

    ctx.shadowBlur = 0;

    points.forEach((point) => {
      ctx.beginPath();
      ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = "#090b12";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(point.x, point.y, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    });

    ctx.restore();
  }

  /* ---------- BAR CHART ---------- */
  function renderBarMode(
    ctx,
    data,
    width,
    height,
    max,
    left,
    top,
    plotH,
    plotW
  ) {
    const slot = plotW / data.length;
    const barW = Math.min(22, slot * 0.28);
    const baseline = top + plotH;

    data.forEach((d, i) => {
      const cx = left + slot * i + slot / 2;

      const incH = (d.income / max) * plotH;
      const expH = (d.expense / max) * plotH;

      const incomeGradient = ctx.createLinearGradient(
        0,
        baseline - incH,
        0,
        baseline
      );

      incomeGradient.addColorStop(0, "#8db9ed");
      incomeGradient.addColorStop(0.5, "#477bb8");
      incomeGradient.addColorStop(1, "#244b7c");

      const expenseGradient = ctx.createLinearGradient(
        0,
        baseline - expH,
        0,
        baseline
      );

      expenseGradient.addColorStop(0, "#ff8797");
      expenseGradient.addColorStop(0.5, "#e63950");
      expenseGradient.addColorStop(1, "#92263b");

      if (incH > 0) {
        ctx.fillStyle = incomeGradient;

        roundRect(
          ctx,
          cx - barW - 2,
          baseline - incH,
          barW,
          incH,
          5
        );

        ctx.fill();
      }

      if (expH > 0) {
        ctx.fillStyle = expenseGradient;

        roundRect(
          ctx,
          cx + 2,
          baseline - expH,
          barW,
          expH,
          5
        );

        ctx.fill();
      }

      ctx.fillStyle =
        d.key === viewMonth ? "#ffffff" : TEXT_COLOR;

      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.font = "600 11px Rajdhani, sans-serif";

      ctx.fillText(shortMonth(d.key), cx, height - 8);
    });
  }

  /* ---------- AREA CHART ---------- */
  function renderAreaMode(
    ctx,
    data,
    width,
    height,
    max,
    left,
    top,
    plotH,
    plotW
  ) {
    const baseline = top + plotH;
    const slot = plotW / (data.length - 1);

    const incomePoints = [];
    const expensePoints = [];

    data.forEach((d, i) => {
      const x = left + slot * i;

      incomePoints.push({
        x,
        y: baseline - (d.income / max) * plotH
      });

      expensePoints.push({
        x,
        y: baseline - (d.expense / max) * plotH
      });
    });

    drawAreaSeries(ctx, expensePoints, baseline, EXPENSE_COLOR);
    drawAreaSeries(ctx, incomePoints, baseline, INCOME_COLOR);

    data.forEach((d, i) => {
      const x = left + slot * i;

      ctx.fillStyle =
        d.key === viewMonth ? "#ffffff" : TEXT_COLOR;

      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.font = "600 11px Rajdhani, sans-serif";

      ctx.fillText(shortMonth(d.key), x, height - 8);
    });
  }

  /* ---------- MAIN CHART RENDER ---------- */
  function renderBars() {
    const canvas = $("bars");

    if (!canvas || !canvas.parentElement) return;

    const width = Math.max(
      260,
      Math.floor(contentWidth(canvas.parentElement)) || 260
    );

    const height = 240;

    canvas.style.width = width + "px";

    const ctx = prepCanvas(canvas, width, height);

    if (!ctx) return;

    const keys = [];

    for (let i = 5; i >= 0; i--) {
      keys.push(shiftMonth(viewMonth, -i));
    }

    const data = keys.map((key) => ({
      key,
      ...sums(inMonth(key))
    }));

    const max = Math.max(
      1,
      ...data.map((d) => Math.max(d.income, d.expense))
    );

    const left = 44;
    const bottom = 28;
    const top = 12;
    const plotH = height - bottom - top;
    const plotW = width - left - 8;

    drawGrid(ctx, width, left, top, plotH, max);

    if (chartMode === "area") {
      renderAreaMode(
        ctx, data, width, height, max,
        left, top, plotH, plotW
      );
    } else {
      renderBarMode(
        ctx, data, width, height, max,
        left, top, plotH, plotW
      );
    }

    updateChartModeToggle();
  }

  /* ---------- BUDGETS ---------- */
  function renderBudgets() {
    const box = $("budget-list");

    box.replaceChildren();

    const spent = new Map(spendByCategory(viewMonth));
    const entries = Object.entries(state.budgets);

    if (!entries.length) {
      const p = document.createElement("p");

      p.className = "muted";
      p.textContent =
        "No budgets yet. Tap “Set budgets” to keep your spending in check.";

      box.append(p);
      return;
    }

    entries.forEach(([name, limit]) => {
      const used = spent.get(name) || 0;
      const ratio = used / limit;

      const level =
        ratio > 1 ? "over" :
        ratio >= 0.8 ? "warn" : "ok";

      const row = document.createElement("div");
      row.className = "budget-row " + level;

      const head = document.createElement("div");
      head.className = "budget-head";

      const title = document.createElement("span");
      title.textContent = iconOf("expense", name) + " " + name;

      const figures = document.createElement("b");
      figures.textContent = money(used) + " / " + money(limit);

      head.append(title, figures);

      const track = document.createElement("div");
      track.className = "track";

      track.setAttribute("role", "progressbar");
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", "100");

      track.setAttribute(
        "aria-valuenow",
        String(Math.min(100, Math.round(ratio * 100)))
      );

      track.setAttribute("aria-label", name + " budget used");

      const fill = document.createElement("i");
      fill.style.width = Math.min(100, ratio * 100) + "%";

      track.append(fill);

      const note = document.createElement("small");

      note.textContent = ratio > 1
        ? "Over budget by " + money(used - limit)
        : money(limit - used) + " left";

      row.append(head, track, note);
      box.append(row);
    });
  }

  function openBudgetDialog() {
    const wrap = $("budget-fields");

    wrap.replaceChildren();
    $("budget-error").textContent = "";

    CATEGORIES.expense.forEach(([name, icon]) => {
      const label = document.createElement("label");
      label.className = "field";

      label.append(icon + " " + name);

      const input = document.createElement("input");

      input.type = "number";
      input.min = "0";
      input.max = "1000000000";
      input.step = "1";
      input.inputMode = "decimal";
      input.placeholder = "No budget";
      input.dataset.category = name;
      input.value = state.budgets[name] || "";

      label.append(input);
      wrap.append(label);
    });

    openDialog($("budget-dialog"));
  }

  $("budget-form").addEventListener("submit", (event) => {
    event.preventDefault();

    const budgets = {};
    let invalid = false;

    $("budget-fields").querySelectorAll("input").forEach((input) => {
      const text = input.value.trim();

      if (!text) return;

      const value = round2(Number(text));

      if (!Number.isFinite(value) ||
          value < 0 ||
          value > 1e9) {
        invalid = true;
        return;
      }

      if (value > 0) {
        budgets[input.dataset.category] = value;
      }
    });

    if (invalid) {
      $("budget-error").textContent =
        "Please enter valid amounts.";
      return;
    }

    state.budgets = budgets;

    save();
    closeDialog($("budget-dialog"));
    renderAll();

    toast("Budgets saved.");
  });

  /* ---------- TRANSACTION LIST ---------- */
  function fillCategoryFilter() {
    const select = $("f-category");
    const current = filters.category;

    select.replaceChildren();

    const all = document.createElement("option");

    all.value = "all";
    all.textContent = "All categories";

    select.append(all);

    const names = new Set([
      ...CATEGORIES.expense,
      ...CATEGORIES.income
    ].map((c) => c[0]));

    names.forEach((name) => {
      const option = document.createElement("option");

      option.value = name;
      option.textContent = name;

      select.append(option);
    });

    select.value = current;
  }

  function filteredTx() {
    const q = filters.q.trim().toLowerCase();

    let list = state.tx.filter((t) => {
      if (!filters.all && !t.date.startsWith(viewMonth)) {
        return false;
      }

      if (filters.type !== "all" && t.type !== filters.type) {
        return false;
      }

      if (filters.category !== "all" &&
          t.category !== filters.category) {
        return false;
      }

      if (q && !(
        t.note.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      )) {
        return false;
      }

      return true;
    });

    const byDateDesc = (a, b) =>
      a.date < b.date ? 1 :
      a.date > b.date ? -1 : 0;

    if (filters.sort === "old") {
      list.sort((a, b) => -byDateDesc(a, b));
    } else if (filters.sort === "high") {
      list.sort((a, b) => b.amount - a.amount);
    } else if (filters.sort === "low") {
      list.sort((a, b) => a.amount - b.amount);
    } else {
      list.sort(byDateDesc);
    }

    return list;
  }

  function iconButton(label, text, handler, extra) {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "icon-btn" + (extra ? " " + extra : "");
    button.setAttribute("aria-label", label);
    button.title = label;
    button.textContent = text;

    button.addEventListener("click", handler);

    return button;
  }

  function renderList() {
    const list = filteredTx();
    const ul = $("tx-list");
    const empty = $("tx-empty");

    ul.replaceChildren();

    $("tx-count").textContent =
      list.length + (list.length === 1 ? " entry" : " entries");

    if (!list.length) {
      empty.hidden = false;

      empty.textContent = state.tx.length
        ? "Nothing matches these filters."
        : "No transactions yet. Tap “Add Transaction”, or add sample data from the bottom to explore.";

      $("show-more").hidden = true;
      return;
    }

    empty.hidden = true;

    list.slice(0, shown).forEach((t) => {
      const li = document.createElement("li");

      li.className = "tx " + t.type;

      const icon = document.createElement("span");

      icon.className = "tx-icon";
      icon.textContent = iconOf(t.type, t.category);

      const info = document.createElement("div");

      info.className = "tx-info";

      const title = document.createElement("strong");
      title.textContent = t.note || t.category;

      const meta = document.createElement("small");

      meta.textContent =
        t.category + " • " + t.method + " • " + prettyDate(t.date);

      info.append(title, meta);

      const amount = document.createElement("b");

      amount.className = "tx-amount";

      amount.textContent =
        (t.type === "income" ? "+" : "−") + money(t.amount);

      const actions = document.createElement("div");

      actions.className = "tx-actions";

      actions.append(
        iconButton(
          "Edit transaction",
          "✎",
          () => openTxDialog(t.id)
        ),
        iconButton(
          "Delete transaction",
          "🗑",
          () => removeTx(t.id),
          "del"
        )
      );

      li.append(icon, info, amount, actions);
      ul.append(li);
    });

    $("show-more").hidden = list.length <= shown;
  }

  /* ---------- ADD / EDIT / DELETE ---------- */
  function openDialog(dialog) {
    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  }

  function closeDialog(dialog) {
    if (typeof dialog.close === "function") {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
  }

  const currentType = () =>
    document.querySelector(
      '#tx-form input[name="type"]:checked'
    ).value;

  function fillCategorySelect(selected) {
    const select = $("f-cat");

    select.replaceChildren();

    CATEGORIES[currentType()].forEach(([name, icon]) => {
      const option = document.createElement("option");

      option.value = name;
      option.textContent = icon + " " + name;

      select.append(option);
    });

    if (selected &&
        [...select.options].some((o) => o.value === selected)) {
      select.value = selected;
    }
  }

  function openTxDialog(id) {
    editingId = id || null;

    const existing = id
      ? state.tx.find((t) => t.id === id)
      : null;

    $("tx-title").textContent =
      existing ? "Edit transaction" : "Add transaction";

    $("tx-error").textContent = "";

    const typeValue = existing ? existing.type : "expense";

    document.querySelector(
      '#tx-form input[name="type"][value="' + typeValue + '"]'
    ).checked = true;

    fillCategorySelect(existing ? existing.category : "");

    $("f-method").replaceChildren();

    METHODS.forEach((m) => {
      const option = document.createElement("option");

      option.value = m;
      option.textContent = m;

      $("f-method").append(option);
    });

    $("f-amount").value = existing ? existing.amount : "";
    $("f-date").value = existing ? existing.date : todayStr();
    $("f-method").value = existing ? existing.method : "UPI";
    $("f-note").value = existing ? existing.note : "";

    openDialog($("tx-dialog"));
    $("f-amount").focus();
  }

  document.querySelectorAll(
    '#tx-form input[name="type"]'
  ).forEach((radio) => {
    radio.addEventListener("change", () => {
      fillCategorySelect("");
    });
  });

  $("tx-form").addEventListener("submit", (event) => {
    event.preventDefault();

    const candidate = cleanTx({
      id: editingId || uid(),
      type: currentType(),
      amount: $("f-amount").value,
      category: $("f-cat").value,
      date: $("f-date").value,
      method: $("f-method").value,
      note: $("f-note").value
    });

    if (!candidate) {
      $("tx-error").textContent =
        "Enter an amount above 0 and a valid date.";
      return;
    }

    if (editingId) {
      const index = state.tx.findIndex(
        (t) => t.id === editingId
      );

      if (index !== -1) {
        state.tx[index] = candidate;
      }
    } else {
      state.tx.push(candidate);
    }

    save();
    closeDialog($("tx-dialog"));

    viewMonth = candidate.date.slice(0, 7);

    renderAll();

    toast(
      editingId
        ? "Transaction updated."
        : "Transaction added."
    );

    editingId = null;
  });

  $("tx-cancel").addEventListener("click", () =>
    closeDialog($("tx-dialog"))
  );

  $("budget-cancel").addEventListener("click", () =>
    closeDialog($("budget-dialog"))
  );

  function removeTx(id) {
    const index = state.tx.findIndex((t) => t.id === id);

    if (index === -1) return;

    lastDeleted = state.tx[index];

    state.tx.splice(index, 1);

    save();
    renderAll();

    toast("Transaction deleted.", {
      label: "Undo",

      run: () => {
        if (!lastDeleted) return;

        state.tx.push(lastDeleted);
        lastDeleted = null;

        save();
        renderAll();
      }
    });
  }

  /* ---------- TOAST ---------- */
  function toast(message, action) {
    const box = $("toast");

    clearTimeout(toastTimer);
    box.replaceChildren();

    const text = document.createElement("span");

    text.textContent = message;

    box.append(text);

    if (action) {
      const button = document.createElement("button");

      button.type = "button";
      button.textContent = action.label;

      button.addEventListener("click", () => {
        action.run();
        box.hidden = true;
      });

      box.append(button);
    }

    box.hidden = false;

    toastTimer = setTimeout(() => {
      box.hidden = true;
    }, action ? 6000 : 3200);
  }

  /* ---------- EXPORT / IMPORT ---------- */
  function download(filename, content, type) {
    const blob = new Blob([content], { type });

    const link = document.createElement("a");

    link.href = URL.createObjectURL(blob);
    link.download = filename;

    document.body.append(link);

    link.click();
    link.remove();

    setTimeout(() => {
      URL.revokeObjectURL(link.href);
    }, 1000);
  }

  function csvCell(value) {
    let text = String(value ?? "");

    if (/^[=+\-@\t\r]/.test(text)) {
      text = "'" + text;
    }

    return '"' + text.replace(/"/g, '""') + '"';
  }

  $("export-csv").addEventListener("click", () => {
    if (!state.tx.length) {
      toast("Nothing to export yet.");
      return;
    }

    const rows = [
      ["Date", "Type", "Category", "Amount", "Method", "Note"]
    ];

    [...state.tx]
      .sort((a, b) =>
        a.date < b.date ? -1 :
        a.date > b.date ? 1 : 0
      )
      .forEach((t) => {
        rows.push([
          t.date,
          t.type,
          t.category,
          t.amount.toFixed(2),
          t.method,
          t.note
        ]);
      });

    const csv = "\uFEFF" + rows
      .map((r) => r.map(csvCell).join(","))
      .join("\r\n");

    download(
      "spendsense-" + todayStr() + ".csv",
      csv,
      "text/csv;charset=utf-8"
    );
  });

  $("export-json").addEventListener("click", () => {
    const payload = {
      app: "spendsense",
      version: 1,
      exportedAt: new Date().toISOString(),
      tx: state.tx,
      budgets: state.budgets
    };

    download(
      "spendsense-backup-" + todayStr() + ".json",
      JSON.stringify(payload, null, 2),
      "application/json"
    );
  });

  $("import-btn").addEventListener("click", () =>
    $("import-file").click()
  );

  $("import-file").addEventListener("change", async (event) => {
    const file = event.target.files[0];

    event.target.value = "";

    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast("File is too large (max 5 MB).");
      return;
    }

    try {
      const incoming = cleanState(
        JSON.parse(await file.text())
      );

      const known = new Set(state.tx.map((t) => t.id));

      let added = 0;

      incoming.tx.forEach((t) => {
        if (!known.has(t.id)) {
          state.tx.push(t);
          added++;
        }
      });

      Object.entries(incoming.budgets).forEach(([name, value]) => {
        if (state.budgets[name] === undefined) {
          state.budgets[name] = value;
        }
      });

      save();
      renderAll();

      toast(
        "Imported " + added + " transaction" +
        (added === 1 ? "" : "s") + "."
      );
    } catch (error) {
      toast("That file is not a valid SpendSense backup.");
    }
  });

  /* ---------- SAMPLE + CLEAR ---------- */
  $("sample-btn").addEventListener("click", () => {
    const now = new Date();
    const samples = [];

    for (let back = 0; back < 3; back++) {
      const base = new Date(
        now.getFullYear(),
        now.getMonth() - back,
        1
      );

      const key = monthKeyOf(base);

      const lastDay = new Date(
        base.getFullYear(),
        base.getMonth() + 1,
        0
      ).getDate();

      const day = (n) =>
        key + "-" + pad(Math.min(n, lastDay));

      samples.push(
        {
          type: "income",
          amount: 20000,
          category: "Pocket Money",
          date: day(1),
          method: "Bank",
          note: "Monthly allowance"
        },
        {
          type: "income",
          amount: 3500 + back * 700,
          category: "Freelance",
          date: day(12),
          method: "UPI",
          note: "Website gig"
        },
        {
          type: "expense",
          amount: 6500,
          category: "Rent",
          date: day(2),
          method: "Bank",
          note: "Room rent"
        },
        {
          type: "expense",
          amount: 1450,
          category: "Bills",
          date: day(5),
          method: "UPI",
          note: "Mobile + internet"
        },
        {
          type: "expense",
          amount: 420 + back * 60,
          category: "Food",
          date: day(6),
          method: "UPI",
          note: "Lunch"
        },
        {
          type: "expense",
          amount: 1850,
          category: "Fuel",
          date: day(8),
          method: "Cash",
          note: "Bike fuel"
        },
        {
          type: "expense",
          amount: 2299,
          category: "Shopping",
          date: day(11),
          method: "Card",
          note: "Headphones"
        },
        {
          type: "expense",
          amount: 650,
          category: "Entertainment",
          date: day(14),
          method: "UPI",
          note: "Movie night"
        },
        {
          type: "expense",
          amount: 780,
          category: "Food",
          date: day(18),
          method: "UPI",
          note: "Dinner with friends"
        },
        {
          type: "expense",
          amount: 1200,
          category: "Education",
          date: day(20),
          method: "UPI",
          note: "Course material"
        },
        {
          type: "expense",
          amount: 340,
          category: "Transport",
          date: day(23),
          method: "Cash",
          note: "Metro card"
        },
        {
          type: "expense",
          amount: 560,
          category: "Health",
          date: day(26),
          method: "UPI",
          note: "Pharmacy"
        }
      );
    }

    samples.forEach((t) => {
      const clean = cleanTx({ ...t, id: uid() });

      if (clean) {
        state.tx.push(clean);
      }
    });

    if (!Object.keys(state.budgets).length) {
      state.budgets = {
        Food: 3000,
        Fuel: 2000,
        Shopping: 2500,
        Entertainment: 1000
      };
    }

    save();

    viewMonth = monthKeyOf(now);

    renderAll();

    toast("Sample data added.");
  });

  $("clear-btn").addEventListener("click", () => {
    if (!state.tx.length &&
        !Object.keys(state.budgets).length) {
      toast("Nothing to clear.");
      return;
    }

    if (!confirm(
      "Delete ALL transactions and budgets from this browser? Export a backup first if you need one."
    )) {
      return;
    }

    state = { tx: [], budgets: {} };

    save();
    renderAll();

    toast("All data cleared.");
  });

  /* ---------- EVENTS ---------- */
  $("prev-month").addEventListener("click", () => {
    viewMonth = shiftMonth(viewMonth, -1);

    shown = PAGE_SIZE;

    renderAll();
  });

  $("next-month").addEventListener("click", () => {
    viewMonth = shiftMonth(viewMonth, 1);

    shown = PAGE_SIZE;

    renderAll();
  });

  $("this-month").addEventListener("click", () => {
    viewMonth = monthKeyOf(new Date());

    shown = PAGE_SIZE;

    renderAll();
  });

  $("add-btn").addEventListener("click", () =>
    openTxDialog(null)
  );

  $("budget-btn").addEventListener("click", openBudgetDialog);

  $("f-search").addEventListener("input", (e) => {
    filters.q = e.target.value;

    shown = PAGE_SIZE;

    renderList();
  });

  $("f-type").addEventListener("change", (e) => {
    filters.type = e.target.value;

    shown = PAGE_SIZE;

    renderList();
  });

  $("f-category").addEventListener("change", (e) => {
    filters.category = e.target.value;

    shown = PAGE_SIZE;

    renderList();
  });

  $("f-sort").addEventListener("change", (e) => {
    filters.sort = e.target.value;

    renderList();
  });

  $("f-all").addEventListener("change", (e) => {
    filters.all = e.target.checked;

    shown = PAGE_SIZE;

    renderList();
  });

  $("show-more").addEventListener("click", () => {
    shown += PAGE_SIZE;

    renderList();
  });

  document.addEventListener("keydown", (event) => {
    const tag = (event.target.tagName || "").toLowerCase();

    if (
      event.key === "n" &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !["input", "textarea", "select"].includes(tag) &&
      !document.querySelector("dialog[open]")
    ) {
      event.preventDefault();

      openTxDialog(null);
    }
  });

  let resizeTimer = null;

  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);

    resizeTimer = setTimeout(() => {
      renderDonut();
      renderBars();
    }, 150);
  });

  /* ---------- RENDER ---------- */
  function renderAll() {
    renderSummary();
    renderDonut();
    renderBars();
    renderBudgets();
    renderList();
  }

    /* ---------- RECURRING (auto-add every month) ---------- */
  const REC_KEY = "spendsense:recurring:v1";

  function cleanRule(r) {
    if (!r || typeof r !== "object") return null;

    const base = cleanTx({
      id: "x", type: r.type, amount: r.amount, category: r.category,
      date: "2000-01-01", method: r.method, note: r.note
    });

    const day = Math.floor(Number(r.day));
    const start = typeof r.start === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(r.start) ? r.start : null;
    const last = typeof r.last === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(r.last) ? r.last : "";
    const id = typeof r.id === "string" && r.id.length > 0 && r.id.length <= 40 ? r.id : null;

    if (!base || !(day >= 1 && day <= 28) || !start || !id) return null;

    return {
      id, type: base.type, amount: base.amount, category: base.category,
      method: base.method, note: base.note, day, start, last
    };
  }

  function loadRules() {
    try {
      const raw = JSON.parse(localStorage.getItem(REC_KEY) || "[]");
      return (Array.isArray(raw) ? raw : []).map(cleanRule).filter(Boolean);
    } catch (error) {
      return [];
    }
  }

  let rules = loadRules();

  function saveRules() {
    try {
      localStorage.setItem(REC_KEY, JSON.stringify(rules));
    } catch (error) {
      toast("Could not save recurring rules.");
    }
  }

  // Adds every due month once. Deleted entries are never re-added (we remember the last month).
  function applyRecurring() {
    const nowKey = monthKeyOf(new Date());
    const today = todayStr();
    const have = new Set(state.tx.map((t) => t.id));
    let added = 0;
    let changed = false;

    rules.forEach((rule) => {
      let key = rule.last ? shiftMonth(rule.last, 1) : rule.start;
      if (key < rule.start) key = rule.start;

      let guard = 0;
      while (key <= nowKey && guard++ < 240) {
        const date = key + "-" + pad(rule.day);
        if (date > today) break;

        const id = "rec-" + rule.id + "-" + key;

        if (!have.has(id)) {
          const tx = cleanTx({
            id, type: rule.type, amount: rule.amount, category: rule.category,
            date, method: rule.method, note: rule.note
          });

          if (tx) {
            state.tx.push(tx);
            have.add(id);
            added++;
          }
        }

        rule.last = key;
        changed = true;
        key = shiftMonth(key, 1);
      }
    });

    if (changed) saveRules();

    if (added) {
      save();
      toast(added + " recurring transaction" + (added === 1 ? "" : "s") + " added.");
    }

    return added;
  }

  function fillRuleCategories(selected) {
    const select = $("r-cat");
    select.replaceChildren();

    CATEGORIES[$("r-type").value].forEach(([name, icon]) => {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = icon + " " + name;
      select.append(option);
    });

    if (selected && [...select.options].some((o) => o.value === selected)) select.value = selected;
  }

  function openRuleDialog() {
    $("r-error").textContent = "";
    $("r-type").value = "expense";
    fillRuleCategories("");

    $("r-method").replaceChildren();
    METHODS.forEach((m) => {
      const option = document.createElement("option");
      option.value = m;
      option.textContent = m;
      $("r-method").append(option);
    });

    $("r-amount").value = "";
    $("r-day").value = String(Math.min(28, new Date().getDate()));
    $("r-start").value = monthKeyOf(new Date());
    $("r-note").value = "";

    openDialog($("rule-dialog"));
    $("r-amount").focus();
  }

  $("r-type").addEventListener("change", () => fillRuleCategories(""));
  $("rec-add-btn").addEventListener("click", openRuleDialog);
  $("r-cancel").addEventListener("click", () => closeDialog($("rule-dialog")));

  $("rule-form").addEventListener("submit", (event) => {
    event.preventDefault();

    const rule = cleanRule({
      id: uid(),
      type: $("r-type").value,
      amount: $("r-amount").value,
      category: $("r-cat").value,
      method: $("r-method").value,
      note: $("r-note").value,
      day: $("r-day").value,
      start: $("r-start").value,
      last: ""
    });

    if (!rule) {
      $("r-error").textContent = "Enter an amount above 0, a day from 1 to 28 and a start month.";
      return;
    }

    rules.push(rule);
    saveRules();
    closeDialog($("rule-dialog"));
    applyRecurring();
    renderAll();
    toast("Recurring entry saved.");
  });

  function renderRecurring() {
    const ul = $("rec-list");
    ul.replaceChildren();
    $("rec-empty").hidden = rules.length > 0;

    rules.forEach((rule) => {
      const li = document.createElement("li");
      li.className = "rec-item " + rule.type;

      const icon = document.createElement("span");
      icon.className = "tx-icon";
      icon.textContent = iconOf(rule.type, rule.category);

      const info = document.createElement("div");
      info.className = "tx-info";

      const title = document.createElement("strong");
      title.textContent = rule.note || rule.category;

      const meta = document.createElement("small");
      meta.textContent = money(rule.amount) + " • Day " + rule.day + " every month • " +
        (rule.type === "income" ? "Income" : "Expense") + " • from " + monthLabel(rule.start);

      info.append(title, meta);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "icon-btn del";
      remove.setAttribute("aria-label", "Stop this recurring entry");
      remove.title = "Stop this recurring entry";
      remove.textContent = "🗑";
      remove.addEventListener("click", () => {
        if (!confirm("Stop this recurring entry? Past transactions stay as they are.")) return;
        rules = rules.filter((r) => r.id !== rule.id);
        saveRules();
        renderAll();
        toast("Recurring entry stopped.");
      });

      li.append(icon, info, remove);
      ul.append(li);
    });
  }

  /* ---------- SMART INSIGHTS ---------- */
  function renderInsights() {
    const ul = $("insights-list");
    ul.replaceChildren();
    $("insights-month").textContent = monthLabel(viewMonth);

    const add = (text, level) => {
      const li = document.createElement("li");
      if (level) li.className = level;
      li.textContent = text;
      ul.append(li);
    };

    const list = inMonth(viewMonth);
    const expenses = list.filter((t) => t.type === "expense");

    if (!expenses.length) {
      add("No expenses in " + monthLabel(viewMonth) + " yet. Add one to unlock insights.");
      return;
    }

    const month = sums(list);
    const total = month.expense;
    const cats = spendByCategory(viewMonth);

    const [topName, topValue] = cats[0];
    add("🔝 Top category: " + iconOf("expense", topName) + " " + topName + " — " +
      money(topValue) + " (" + Math.round((topValue / total) * 100) + "% of spending).");

    const biggest = expenses.reduce((a, b) => (b.amount > a.amount ? b : a));
    add("💸 Biggest expense: " + money(biggest.amount) + " on " + (biggest.note || biggest.category) +
      " (" + biggest.date.slice(8) + "/" + biggest.date.slice(5, 7) + ").");

    const [y, m] = viewMonth.split("-").map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const isCurrent = viewMonth === monthKeyOf(new Date());
    const daysPassed = isCurrent ? new Date().getDate() : daysInMonth;
    const perDay = total / Math.max(1, daysPassed);

    add("📅 Average spend: " + money(perDay) + " per day.");

    if (isCurrent && daysPassed < daysInMonth) {
      add("📈 At this pace you will spend about " + money(perDay * daysInMonth) + " by month end.");
    }

    const prev = sums(inMonth(shiftMonth(viewMonth, -1)));
    if (prev.expense > 0) {
      const change = ((total - prev.expense) / prev.expense) * 100;
      if (Math.abs(change) < 1) add("⚖️ Spending is about the same as last month.");
      else if (change > 0) add("▲ Spending is " + Math.round(change) + "% higher than last month.", "warn");
      else add("▼ Spending is " + Math.round(-change) + "% lower than last month. Nice!");
    }

    Object.entries(state.budgets).forEach(([name, limit]) => {
      const used = cats.find((c) => c[0] === name);
      const ratio = (used ? used[1] : 0) / limit;
      if (ratio > 1) add("🚨 " + name + " budget exceeded by " + money(used[1] - limit) + ".", "bad");
      else if (ratio >= 0.8) add("⚠️ " + name + " budget is " + Math.round(ratio * 100) + "% used.", "warn");
    });

    if (month.income > 0) {
      const rate = Math.round((month.net / month.income) * 100);
      add(rate >= 20
        ? "💰 You saved " + rate + "% of your income. Great going!"
        : "💡 You saved " + rate + "% of your income. Aim for 20% or more.", rate >= 20 ? "" : "warn");
    }
  }

  /* Re-render the new panels together with everything else. */
  const renderEverything = renderAll;
  renderAll = function () {
    renderEverything();
    renderInsights();
    renderRecurring();
  };

  applyRecurring();

  fillCategoryFilter();
  setupChartModeToggle();
  renderAll();
})();
