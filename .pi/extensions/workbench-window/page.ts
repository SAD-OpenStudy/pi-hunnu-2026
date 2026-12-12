/**
 * Read-only workbench page.
 *
 * The page has no external assets; all data arrives through /api/state.
 */

export const PAGE_HTML = String.raw`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pi 工作台</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #f5f6f8;
    --card: #ffffff;
    --text: #1c1f24;
    --muted: #6b7280;
    --line: #e3e6ea;
    --accent: #2563eb;
    --ok: #15803d;
    --warn: #b45309;
    --err: #b91c1c;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #14171c;
      --card: #1c2027;
      --text: #e7e9ee;
      --muted: #9aa3af;
      --line: #2b3038;
      --accent: #6ea8fe;
      --ok: #4ade80;
      --warn: #fbbf24;
      --err: #f87171;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 20px;
    background: var(--bg);
    color: var(--text);
    font-family: "Segoe UI", "Microsoft YaHei", system-ui, sans-serif;
    font-size: 14px;
    line-height: 1.6;
  }
  .wrap { max-width: 1080px; margin: 0 auto; }
  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 14px;
  }
  h1 { margin: 0 0 2px; font-size: 20px; font-weight: 650; }
  h2 { margin: 0 0 10px; font-size: 14px; font-weight: 650; }
  .muted { color: var(--muted); }
  .small { font-size: 12px; }
  .error { color: var(--err); min-height: 0; margin: 0 0 10px; }
  .meta { display: flex; align-items: center; gap: 12px; color: var(--muted); font-size: 12px; white-space: nowrap; }
  button {
    border: 1px solid var(--line);
    background: var(--card);
    color: var(--text);
    border-radius: 8px;
    padding: 5px 12px;
    font-size: 12px;
    cursor: pointer;
  }
  button:hover { border-color: var(--accent); color: var(--accent); }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
  @media (max-width: 760px) { .grid { grid-template-columns: 1fr; } }
  .card {
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 14px 16px;
    min-height: 110px;
  }
  .card.wide { grid-column: 1 / -1; }
  .row { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; border-bottom: 1px dashed var(--line); }
  .row:last-child { border-bottom: 0; }
  .row .label { color: var(--muted); }
  .row .value { text-align: right; word-break: break-all; }
  .bar { height: 8px; border-radius: 999px; background: var(--line); overflow: hidden; margin: 8px 0 10px; }
  .fill { height: 100%; background: var(--accent); border-radius: 999px; }
  ul { list-style: none; margin: 0; padding: 0; }
  .task-item { display: flex; align-items: center; gap: 8px; padding: 4px 0; border-bottom: 1px dashed var(--line); }
  .task-item:last-child { border-bottom: 0; }
  .task-title { flex: 1; }
  .badge { font-size: 11px; padding: 1px 7px; border-radius: 999px; border: 1px solid var(--line); color: var(--muted); }
  .badge.done { color: var(--ok); border-color: var(--ok); }
  .badge.in_progress { color: var(--warn); border-color: var(--warn); }
  .stage { display: flex; align-items: center; gap: 8px; padding: 3px 0; }
  .stage .name { flex: 1; }
  .stage.current .name { color: var(--accent); font-weight: 650; }
  pre {
    margin: 6px 0 0;
    padding: 10px;
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: 8px;
    white-space: pre-wrap;
    word-break: break-word;
    font-family: "Cascadia Mono", Consolas, monospace;
    font-size: 12px;
    max-height: 240px;
    overflow: auto;
  }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>Pi 工作台</h1>
      <div id="cwd" class="muted small"></div>
    </div>
    <div class="meta">
      <span id="model"></span>
      <span id="updated"></span>
      <button id="refresh" type="button">刷新</button>
    </div>
  </header>
  <p id="error" class="error"></p>
  <main class="grid">
    <section class="card">
      <h2>任务</h2>
      <div id="tasks"></div>
    </section>
    <section class="card">
      <h2>进度</h2>
      <div id="progress"></div>
    </section>
    <section class="card">
      <h2>用量</h2>
      <div id="usage"></div>
    </section>
    <section class="card">
      <h2>仓库</h2>
      <div id="repo"></div>
    </section>
    <section class="card wide">
      <h2>摘要</h2>
      <div id="summary"></div>
    </section>
  </main>
</div>
<script>
(function () {
  var params = new URLSearchParams(window.location.search);
  var token = params.get("token") || "";
  var timer = null;

  function byId(id) { return document.getElementById(id); }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function add(parent, tag, text, className) {
    var node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (className) node.className = className;
    parent.appendChild(node);
    return node;
  }

  function statusLabel(status) {
    if (status === "done") return "已完成";
    if (status === "in_progress") return "进行中";
    return "待开始";
  }

  function row(parent, label, value) {
    var line = add(parent, "div", null, "row");
    add(line, "span", label, "label");
    add(line, "span", value === undefined || value === null ? "—" : value, "value");
  }

  function renderTasks(tasks) {
    var box = byId("tasks");
    clear(box);
    if (!tasks.available) {
      add(box, "p", tasks.note || "任务数据尚未接入", "muted small");
      return;
    }
    if (!tasks.tasks.length) add(box, "p", "暂无任务", "muted small");
    var list = add(box, "ul", null, "");
    tasks.tasks.forEach(function (task) {
      var item = add(list, "li", null, "task-item");
      var badge = add(item, "span", statusLabel(task.status), "badge " + task.status);
      badge.title = task.stage ? "阶段：" + task.stage : "";
      add(item, "span", task.title, "task-title");
      add(item, "span", task.verified ? "已验收" : "未验收", "muted small");
    });
  }

  function renderProgress(tasks) {
    var box = byId("progress");
    clear(box);
    var progress = tasks.progress;
    if (!progress) {
      add(box, "p", "进度数据尚未接入", "muted small");
      return;
    }
    add(box, "div", progress.currentStageLabel + " · " + progress.percent + "%", "");
    var bar = add(box, "div", null, "bar");
    var fill = add(bar, "div", null, "fill");
    fill.style.width = Math.max(0, Math.min(100, Number(progress.percent) || 0)) + "%";
    (progress.stages || []).forEach(function (stage) {
      var line = add(box, "div", null, stage.isCurrent ? "stage current" : "stage");
      add(line, "span", stage.label, "name");
      add(line, "span", stage.done + "/" + stage.total, "muted small");
    });
    if (progress.gaps && progress.gaps.length) {
      add(box, "p", "缺口：" + progress.gaps.join("；"), "muted small");
    }
  }

  function renderUsage(usage) {
    var box = byId("usage");
    clear(box);
    row(box, "模型", usage.model);
    row(box, "输入 tokens", usage.input);
    row(box, "输出 tokens", usage.output);
    row(box, "费用", "$" + Number(usage.cost || 0).toFixed(3));
    var contextText = usage.contextPercent === null || usage.contextPercent === undefined
      ? "—"
      : usage.contextPercent + "%";
    row(box, "上下文", contextText);
  }

  function renderRepo(repo) {
    var box = byId("repo");
    clear(box);
    if (!repo.available) {
      add(box, "p", repo.reason || "当前目录不是 Git 仓库", "muted small");
      return;
    }
    row(box, "分支", repo.branch || "—");
    row(box, "改动", repo.changes.length + " 处");
    var list = add(box, "ul", null, "small");
    (repo.changes || []).slice(0, 8).forEach(function (change) {
      add(list, "li", change.status + " " + change.path, "muted");
    });
    if (repo.changes.length > 8) add(box, "p", "另有 " + (repo.changes.length - 8) + " 处未显示", "muted small");
    if (repo.diffStat) add(box, "pre", repo.diffStat);
    if (repo.recent && repo.recent.length) add(box, "pre", repo.recent.join("\n"));
  }

  function renderSummary(tasks) {
    var box = byId("summary");
    clear(box);
    var summary = tasks.summary;
    if (!summary) {
      add(box, "p", "摘要数据尚未接入", "muted small");
      return;
    }
    row(box, "阶段", summary.currentStageLabel);
    row(box, "耗时", summary.elapsedText);
    row(box, "已完成", (summary.completedTasks || []).length);
    row(box, "待完成", (summary.pendingTasks || []).length);
    if (summary.artifacts && summary.artifacts.length) {
      row(box, "产出物", summary.artifacts.join("、"));
    }
    if (summary.unverifiedItems && summary.unverifiedItems.length) {
      add(box, "p", "未验证：" + summary.unverifiedItems.join("；"), "muted small");
    }
    if (summary.markdown) add(box, "pre", summary.markdown);
  }

  function render(state) {
    byId("cwd").textContent = state.cwd || "";
    byId("model").textContent = state.usage ? state.usage.model : "";
    byId("updated").textContent = "更新于 " + new Date(state.generatedAt).toLocaleTimeString();
    renderTasks(state.tasks);
    renderProgress(state.tasks);
    renderUsage(state.usage);
    renderRepo(state.repo);
    renderSummary(state.tasks);
  }

  function refresh() {
    if (!token) {
      byId("error").textContent = "缺少访问令牌，请使用 /workbench 输出的地址打开。";
      return;
    }
    fetch("/api/state?token=" + encodeURIComponent(token), { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (state) {
        byId("error").textContent = "";
        render(state);
      })
      .catch(function (err) {
        byId("error").textContent = "刷新失败：" + err.message;
      });
  }

  byId("refresh").addEventListener("click", refresh);
  refresh();
  timer = setInterval(refresh, 3000);
  window.addEventListener("beforeunload", function () {
    if (timer) clearInterval(timer);
  });
})();
</script>
</body>
</html>`;
