/**
 * Workbench chat page.
 *
 * A single local page: conversation list, transcript, composer, and a compact
 * inspector for tasks, usage, repository state, and the task summary.
 */

export const PAGE_HTML = String.raw`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pi 工作台</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%234f46e5'/%3E%3Ctext x='32' y='45' font-size='36' text-anchor='middle' fill='white' font-family='monospace'%3E%CF%80%3C/text%3E%3C/svg%3E">
<style>
  :root {
    color-scheme: light dark;
    --bg: #f4f6fa;
    --panel: #ffffff;
    --panel-soft: #f8fafc;
    --line: #e4e9f1;
    --text: #0f172a;
    --muted: #64748b;
    --faint: #94a3b8;
    --accent: #4f46e5;
    --accent-strong: #4338ca;
    --accent-soft: #eef2ff;
    --ok: #059669;
    --warn: #d97706;
    --danger: #dc2626;
    --user-bubble: #4f46e5;
    --user-text: #ffffff;
    --shadow: 0 1px 2px rgba(15, 23, 42, 0.04), 0 10px 30px rgba(15, 23, 42, 0.06);
    --radius: 14px;
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      --bg: #0a101c;
      --panel: #101827;
      --panel-soft: #0c1422;
      --line: #1f2d44;
      --text: #e6edf7;
      --muted: #94a3b8;
      --faint: #64748b;
      --accent: #818cf8;
      --accent-strong: #a5b4fc;
      --accent-soft: #1a2540;
      --ok: #34d399;
      --warn: #fbbf24;
      --danger: #f87171;
      --user-bubble: #4f46e5;
      --user-text: #ffffff;
      --shadow: 0 1px 2px rgba(0, 0, 0, 0.25), 0 16px 36px rgba(0, 0, 0, 0.3);
    }
  }
  :root[data-theme="dark"] {
    --bg: #0a101c;
    --panel: #101827;
    --panel-soft: #0c1422;
    --line: #1f2d44;
    --text: #e6edf7;
    --muted: #94a3b8;
    --faint: #64748b;
    --accent: #818cf8;
    --accent-strong: #a5b4fc;
    --accent-soft: #1a2540;
    --ok: #34d399;
    --warn: #fbbf24;
    --danger: #f87171;
    --user-bubble: #4f46e5;
    --user-text: #ffffff;
    --shadow: 0 1px 2px rgba(0, 0, 0, 0.25), 0 16px 36px rgba(0, 0, 0, 0.3);
  }
  * { box-sizing: border-box; }
  html, body { height: 100%; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--text);
    font-family: "Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei", system-ui, sans-serif;
    font-size: 14px;
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
    overflow: hidden;
  }
  button, input, textarea { font: inherit; color: inherit; }
  button { cursor: pointer; }
  .app {
    display: grid;
    grid-template-columns: 300px minmax(0, 1fr);
    height: 100vh;
    min-height: 0;
  }
  .app.inspector-closed { grid-template-columns: 300px minmax(0, 1fr); }
  .inspector.closed { display: none; }
  .sidebar {
    display: flex; flex-direction: column; min-height: 0;
    padding: 16px 12px 12px;
    background: var(--panel-soft);
    border-right: 1px solid var(--line);
  }
  .brand { display: flex; align-items: center; gap: 10px; padding: 2px 6px 16px; }
  .logo {
    width: 34px; height: 34px; border-radius: 11px;
    display: grid; place-items: center;
    color: #fff; font-weight: 700; font-size: 17px;
    font-family: "Cascadia Mono", Consolas, monospace;
    background: linear-gradient(135deg, var(--accent), #0891b2);
    box-shadow: 0 6px 16px rgba(79, 70, 229, 0.25);
  }
  .brand-text strong { display: block; font-size: 14px; letter-spacing: -0.01em; }
  .brand-text span { display: block; color: var(--faint); font-size: 11px; letter-spacing: 0.04em; text-transform: uppercase; }
  .new-chat {
    display: flex; align-items: center; justify-content: center; gap: 6px;
    width: 100%; padding: 9px 10px;
    border: 1px solid var(--line); border-radius: 10px;
    background: var(--panel); color: var(--text);
    font-size: 13px; font-weight: 600;
    box-shadow: 0 1px 1px rgba(15, 23, 42, 0.03);
    transition: border-color 0.15s ease, color 0.15s ease;
  }
  .new-chat:hover { border-color: var(--accent); color: var(--accent); }
  .new-chat:disabled { opacity: 0.45; cursor: default; }
  .search { margin: 12px 0 8px; }
  .search input {
    width: 100%; padding: 7px 10px;
    border: 1px solid var(--line); border-radius: 9px;
    background: var(--panel); color: var(--text);
    font-size: 12px; outline: none;
  }
  .search input:focus { border-color: var(--accent); }
  .conv-list { flex: 1; overflow: auto; min-height: 0; padding: 2px 0 8px; }
  .conv {
    width: 100%; text-align: left;
    border: 1px solid transparent; border-radius: 10px;
    background: transparent;
    padding: 8px 9px; margin-bottom: 2px;
    display: block;
  }
  .conv:hover { background: color-mix(in srgb, var(--panel) 60%, transparent); }
  .conv.active { background: var(--panel); border-color: var(--line); box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04); }
  .conv-name { display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 560; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .conv-name .dot { width: 5px; height: 5px; border-radius: 50%; background: var(--accent); flex: 0 0 5px; }
  .conv-preview { margin-top: 1px; color: var(--faint); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .conv-time { margin-top: 1px; color: var(--faint); font-size: 10px; }
  .conv-group { padding: 9px 8px 3px; color: var(--faint); font-size: 10px; letter-spacing: 0.04em; }
  .msg-actions { display: none; gap: 4px; margin-top: 5px; }
  .msg:hover .msg-actions { display: flex; }
  .msg.user .msg-actions { justify-content: flex-end; }
  .msg-action { border: 1px solid var(--line); background: var(--panel); color: var(--faint); border-radius: 6px; padding: 1px 6px; font-size: 10px; }
  .msg-action:hover { color: var(--accent); border-color: var(--accent); }
  @media (hover: none) {
    .msg-actions { display: flex; }
  }
  .sidebar-foot { border-top: 1px solid var(--line); padding: 10px 6px 2px; color: var(--faint); font-size: 11px; }
  .sidebar-foot .model { color: var(--muted); }
  .sidebar-foot .cwd { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
  .side-nav { display: grid; gap: 2px; padding: 8px 2px 6px; }
  .side-nav-item {
    display: flex; align-items: center; gap: 9px;
    border: 0; background: transparent; color: var(--muted);
    border-radius: 8px; padding: 7px 9px; font-size: 12px; text-align: left;
  }
  .side-nav-item:hover { background: var(--panel); color: var(--text); }
  .side-nav-item.active { color: var(--text); background: var(--panel); }
  .side-icon { width: 15px; text-align: center; color: var(--faint); font-size: 14px; }
  .workspace-head { display: flex; align-items: center; justify-content: space-between; padding: 13px 8px 4px; color: var(--faint); font-size: 10px; letter-spacing: 0.05em; text-transform: uppercase; }
  .workspace-actions { display: flex; gap: 2px; }
  .mini-icon { width: 20px; height: 20px; border: 0; background: transparent; color: var(--faint); border-radius: 5px; font-size: 13px; line-height: 1; }
  .mini-icon:hover { color: var(--accent); background: var(--panel); }
  .workspace-path { padding: 0 8px 7px; color: var(--faint); font-size: 10px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sidebar-user { display: flex; align-items: center; gap: 9px; border-top: 1px solid var(--line); padding: 11px 7px 2px; }
  .user-avatar { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent); font-weight: 700; font-size: 12px; }
  .user-main { min-width: 0; }
  .user-main strong { display: block; font-size: 11.5px; font-weight: 600; }
  .user-main span { display: block; color: var(--faint); font-size: 10px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .chat { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: var(--panel); }
  .chat-head {
    display: flex; align-items: center; gap: 12px;
    padding: 15px 24px 8px;
    background: var(--panel);
  }
  .chat-title { min-width: 0; flex: 1; }
  .chat-title h1 { margin: 0; font-size: 16px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .chat-title p { margin: 1px 0 0; color: var(--faint); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .chat-tabs {
    display: flex; align-items: center; gap: 18px;
    padding: 0 24px; border-bottom: 1px solid var(--line);
    min-height: 38px;
  }
  .chat-tab {
    border: 0; border-bottom: 2px solid transparent; background: transparent;
    color: var(--faint); padding: 9px 1px 8px; font-size: 12px;
  }
  .chat-tab:hover { color: var(--text); }
  .chat-tab.active { color: var(--text); border-bottom-color: var(--accent); font-weight: 600; }
  .view-meta { margin-left: auto; color: var(--faint); font-size: 10px; }
  .trajectory { flex: 1; overflow: auto; min-height: 0; padding: 22px 24px; }
  .trajectory-inner { max-width: 860px; margin: 0 auto; }
  .trajectory-step { display: flex; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--line); font-size: 12px; }
  .trajectory-index { color: var(--faint); width: 34px; flex: 0 0 34px; font-family: "Cascadia Mono", Consolas, monospace; font-size: 10px; padding-top: 1px; }
  .trajectory-body { min-width: 0; }
  .trajectory-title { color: var(--text); font-weight: 600; font-size: 12px; }
  .trajectory-detail { margin-top: 3px; color: var(--muted); font-size: 11px; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 100px; overflow: auto; }
  .trajectory-empty { color: var(--faint); font-size: 12px; padding: 30px 0; text-align: center; }
  .actions { display: flex; align-items: center; gap: 7px; }
  .icon-btn {
    width: 30px; height: 30px; border-radius: 9px;
    border: 1px solid var(--line); background: var(--panel);
    display: grid; place-items: center; color: var(--muted);
  }
  .icon-btn:hover { color: var(--accent); border-color: var(--accent); }
  .icon-btn svg { width: 15px; height: 15px; }
  .status {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 4px 9px; border-radius: 999px;
    border: 1px solid var(--line); background: var(--panel);
    color: var(--muted); font-size: 11px; white-space: nowrap;
  }
  .status i { width: 6px; height: 6px; border-radius: 50%; background: var(--ok); }
  .status.busy i { background: var(--warn); animation: pulse 1.2s ease-in-out infinite; }
  .status.waiting { color: var(--warn); border-color: color-mix(in srgb, var(--warn) 35%, var(--line)); }
  .status.waiting i { background: var(--warn); }
  @keyframes pulse { 50% { opacity: 0.3; } }
  .mobile-menu { display: none; }
  .messages { flex: 1; overflow: auto; min-height: 0; padding: 22px 24px 8px; }
  .messages-inner { max-width: 860px; margin: 0 auto; }
  .empty-chat { min-height: 52vh; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; color: var(--muted); }
  .empty-chat .big-logo {
    width: 52px; height: 52px; border-radius: 16px;
    display: grid; place-items: center; color: #fff; font-size: 25px;
    font-family: "Cascadia Mono", Consolas, monospace;
    background: linear-gradient(135deg, var(--accent), #0891b2);
    box-shadow: 0 10px 30px rgba(79, 70, 229, 0.25);
    margin-bottom: 12px;
  }
  .empty-chat h2 { margin: 0 0 4px; color: var(--text); font-size: 17px; font-weight: 650; }
  .empty-chat p { margin: 0; font-size: 12px; max-width: 430px; }
  .suggestions { display: flex; flex-wrap: wrap; justify-content: center; gap: 7px; margin-top: 16px; }
  .suggestion { border: 1px solid var(--line); background: var(--panel); border-radius: 999px; padding: 5px 11px; font-size: 12px; color: var(--muted); }
  .suggestion:hover { border-color: var(--accent); color: var(--accent); }
  .msg { display: flex; gap: 10px; margin-bottom: 16px; }
  .msg.user { justify-content: flex-end; }
  .msg .avatar {
    width: 26px; height: 26px; border-radius: 8px; flex: 0 0 26px;
    display: grid; place-items: center; margin-top: 2px;
    color: #fff; background: linear-gradient(135deg, var(--accent), #0891b2);
    font-size: 13px; font-family: "Cascadia Mono", Consolas, monospace;
  }
  .msg-main { min-width: 0; max-width: 86%; }
  .msg.user .msg-main { max-width: 78%; display: flex; flex-direction: column; align-items: flex-end; }
  .bubble {
    border: 1px solid var(--line); background: var(--panel);
    border-radius: 12px; padding: 9px 12px;
    box-shadow: 0 1px 1px rgba(15, 23, 42, 0.03);
    overflow-wrap: anywhere;
  }
  .msg.user .bubble { background: var(--user-bubble); border-color: var(--user-bubble); color: var(--user-text); border-bottom-right-radius: 4px; }
  .msg.assistant .bubble { border-bottom-left-radius: 4px; }
  .msg-meta { margin-top: 4px; color: var(--faint); font-size: 10px; }
  .msg.user .msg-meta { text-align: right; }
  .bubble p { margin: 0 0 8px; }
  .bubble p:last-child { margin-bottom: 0; }
  .bubble h3 { margin: 10px 0 5px; font-size: 13px; }
  .bubble ul, .bubble ol { margin: 4px 0 8px; padding-left: 18px; }
  .bubble li { margin: 2px 0; }
  .bubble code { padding: 1px 4px; border-radius: 4px; background: var(--panel-soft); border: 1px solid var(--line); font-family: "Cascadia Mono", Consolas, monospace; font-size: 12px; }
  .msg.user .bubble code { background: rgba(255,255,255,0.16); border-color: rgba(255,255,255,0.25); }
  .bubble pre {
    margin: 8px 0; padding: 9px 10px; overflow: auto;
    border: 1px solid var(--line); border-radius: 8px;
    background: var(--panel-soft); color: var(--text);
    font-family: "Cascadia Mono", Consolas, monospace; font-size: 12px; line-height: 1.5;
  }
  .bubble a { color: var(--accent); text-decoration: none; }
  .bubble a:hover { text-decoration: underline; }
  .tool-chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
  .tool-chip { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--line); border-radius: 999px; padding: 1px 7px; color: var(--muted); font-size: 10px; background: var(--panel-soft); }
  .tool-card { margin: -4px 0 16px 36px; border: 1px solid var(--line); background: var(--panel-soft); border-radius: 10px; padding: 8px 10px; max-width: 86%; }
  .tool-card summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 11px; }
  .tool-card summary::-webkit-details-marker { display: none; }
  .tool-card summary .tool-name { color: var(--text); font-family: "Cascadia Mono", Consolas, monospace; font-size: 11px; }
  .tool-card summary .tool-status { margin-left: auto; color: var(--faint); font-size: 10px; }
  .tool-card pre { margin: 7px 0 0; max-height: 180px; overflow: auto; color: var(--muted); font-family: "Cascadia Mono", Consolas, monospace; font-size: 11px; white-space: pre-wrap; }
  .tool-card.error { border-color: color-mix(in srgb, var(--danger) 35%, var(--line)); }
  .tool-card.error summary .tool-name { color: var(--danger); }
  .msg.system { justify-content: center; color: var(--faint); font-size: 11px; }
  .cursor { display: inline-block; width: 6px; height: 14px; margin-left: 2px; vertical-align: -2px; background: var(--accent); animation: blink 1s steps(2, start) infinite; }
  @keyframes blink { 50% { opacity: 0; } }
  .composer { padding: 8px 24px 10px; }
  .composer-inner { max-width: 860px; margin: 0 auto; }
  .composer-box { border: 1px solid var(--line); border-radius: 16px; background: var(--panel); box-shadow: 0 4px 22px rgba(15, 23, 42, 0.06); padding: 10px 12px 8px; position: relative; }
  .composer-box:focus-within { border-color: color-mix(in srgb, var(--accent) 55%, var(--line)); }
  .composer-controls { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 5px; }
  .composer-left, .composer-right { display: flex; align-items: center; gap: 7px; min-width: 0; }
  .round-btn {
    width: 27px; height: 27px; flex: 0 0 27px; border-radius: 50%;
    border: 1px solid var(--line); background: var(--panel); color: var(--muted);
    font-size: 17px; line-height: 1; display: grid; place-items: center;
  }
  .round-btn:hover { color: var(--accent); border-color: var(--accent); }
  .bare-select {
    max-width: 155px; border: 0; background: transparent; color: var(--muted);
    font-size: 11px; padding: 3px 3px; outline: none; cursor: pointer;
  }
  .bare-select:hover { color: var(--text); }
  .bare-select:disabled { opacity: 0.5; }
  .send-circle {
    width: 30px; height: 30px; flex: 0 0 30px; border-radius: 50%;
    border: 1px solid var(--accent); background: var(--accent); color: #fff;
    font-size: 16px; line-height: 1; display: grid; place-items: center;
  }
  .send-circle:disabled { opacity: 0.4; }
  .stop-circle {
    width: 30px; height: 30px; flex: 0 0 30px; border-radius: 50%;
    border: 1px solid color-mix(in srgb, var(--danger) 50%, var(--line));
    background: transparent; color: var(--danger); font-size: 10px;
  }
  .chat-stats {
    display: flex; align-items: center; justify-content: center; gap: 18px;
    padding: 7px 0 0; color: var(--faint); font-size: 10px; font-variant-numeric: tabular-nums;
  }
  .chat-stats span + span::before { content: "·"; margin-right: 18px; color: var(--line); }
  .msg-image { display: block; max-width: min(360px, 100%); max-height: 260px; margin: 6px 0; border-radius: 9px; border: 1px solid var(--line); object-fit: contain; }
  .image-chip { width: 40px; height: 40px; border-radius: 7px; object-fit: cover; border: 1px solid var(--line); }
  .evidence-thumb { display: block; width: 100%; max-height: 220px; object-fit: contain; border: 1px solid var(--line); border-radius: 9px; background: var(--panel); margin-bottom: 5px; }
  .evidence-meta { color: var(--faint); font-size: 10px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .chat-tools {
    display: flex; align-items: center; gap: 14px; flex-wrap: wrap;
    padding: 7px 22px; border-bottom: 1px solid var(--line);
    background: color-mix(in srgb, var(--bg) 88%, var(--panel));
    font-size: 11px; color: var(--faint);
  }
  .tool-field { display: inline-flex; align-items: center; gap: 5px; }
  .tool-field span { font-size: 10px; letter-spacing: 0.03em; color: var(--faint); }
  .tool-field select {
    max-width: 210px; padding: 3px 22px 3px 7px;
    border: 1px solid var(--line); border-radius: 7px;
    background: var(--panel); color: var(--text);
    font-size: 11px; outline: none; cursor: pointer;
  }
  .tool-field select:focus { border-color: var(--accent); }
  .tool-field select:disabled { opacity: 0.5; cursor: default; }
  .tool-note { margin-left: auto; font-size: 10px; color: var(--faint); }
  .approval-notice {
    display: none; margin: 8px 22px 0; padding: 7px 11px;
    border: 1px solid color-mix(in srgb, var(--warn) 35%, var(--line));
    background: color-mix(in srgb, var(--warn) 8%, var(--panel));
    color: var(--warn); border-radius: 9px; font-size: 11px;
  }
  .approval-notice.show { display: block; }
  .file-chips:empty { display: none; }
  .file-chips { display: flex; flex-wrap: wrap; gap: 5px; padding: 0 2px 5px; }
  .file-chip {
    display: inline-flex; align-items: center; gap: 4px;
    border: 1px solid var(--line); border-radius: 6px;
    background: var(--accent-soft); color: var(--accent);
    padding: 1px 6px; font-size: 10px;
    font-family: "Cascadia Mono", Consolas, monospace;
  }
  .file-chip button { border: 0; background: transparent; color: inherit; padding: 0; font-size: 12px; line-height: 1; }
  .file-menu {
    display: none; position: absolute; left: 10px; right: 10px; bottom: calc(100% - 2px);
    max-height: 220px; overflow: auto; z-index: 15;
    border: 1px solid var(--line); border-radius: 10px;
    background: var(--panel); box-shadow: var(--shadow); padding: 4px;
  }
  .file-menu.show { display: block; }
  .file-option { width: 100%; text-align: left; border: 0; background: transparent; border-radius: 6px; padding: 5px 7px; font-size: 11px; display: flex; gap: 6px; }
  .file-option:hover, .file-option.active { background: var(--accent-soft); color: var(--accent); }
  .file-option .path { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .file-option .name { font-family: "Cascadia Mono", Consolas, monospace; color: var(--text); white-space: nowrap; }
  .composer textarea {
    width: 100%; min-height: 24px; max-height: 180px; resize: none;
    padding: 2px 4px; border: 0; outline: none; background: transparent;
    color: var(--text); font-size: 14px; line-height: 1.5;
  }
  .composer textarea::placeholder { color: var(--faint); }
  .composer-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 5px; }
  .hint { color: var(--faint); font-size: 10px; }
  .send {
    border: 1px solid var(--accent); border-radius: 9px;
    background: var(--accent); color: #fff;
    padding: 5px 11px; font-size: 12px; font-weight: 600;
  }
  .send:hover { background: var(--accent-strong); }
  .send:disabled { opacity: 0.4; cursor: default; }
  .stop {
    border: 1px solid color-mix(in srgb, var(--danger) 40%, var(--line));
    background: transparent; color: var(--danger);
    border-radius: 9px; padding: 4px 9px; font-size: 11px;
  }
  .error-banner { display: none; margin: 0 0 10px; padding: 8px 11px; border-radius: 9px; border: 1px solid color-mix(in srgb, var(--danger) 35%, var(--line)); background: color-mix(in srgb, var(--danger) 8%, var(--panel)); color: var(--danger); font-size: 12px; }
  .error-banner.show { display: block; }

  .inspector {
    border-left: 1px solid var(--line); background: var(--panel-soft);
    display: flex; flex-direction: column; min-height: 0;
    position: fixed; top: 0; right: 0; bottom: 0; width: 360px; z-index: 30;
    transform: translateX(100%); transition: transform 0.2s ease;
    box-shadow: -12px 0 30px rgba(15, 23, 42, 0.16);
  }
  .inspector.open { transform: translateX(0); }
  .inspector-head { display: flex; align-items: center; justify-content: space-between; padding: 14px 14px 8px; }
  .inspector-head strong { font-size: 12px; letter-spacing: 0.02em; }
  .tabs { display: flex; gap: 2px; padding: 0 10px 8px; border-bottom: 1px solid var(--line); }
  .tab { flex: 1; border: 0; background: transparent; color: var(--faint); border-radius: 7px; padding: 5px 2px; font-size: 11px; }
  .tab:hover { color: var(--muted); }
  .tab.active { background: var(--panel); color: var(--text); box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05); }
  .inspector-body { padding: 12px 14px; overflow: auto; min-height: 0; }
  .inspector h3 { margin: 0 0 8px; font-size: 12px; font-weight: 600; }
  .kv { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 3px 0; font-size: 12px; }
  .kv .k { color: var(--muted); }
  .kv .v { text-align: right; font-variant-numeric: tabular-nums; }
  .bar { height: 5px; border-radius: 999px; background: var(--line); overflow: hidden; }
  .bar > i { display: block; height: 100%; border-radius: 999px; background: var(--accent); }
  .bar.ok > i { background: var(--ok); }
  .bar.warn > i { background: var(--warn); }
  .bar.danger > i { background: var(--danger); }
  .inspector .task { display: flex; gap: 7px; align-items: flex-start; padding: 5px 0; border-bottom: 1px solid var(--line); font-size: 12px; }
  .inspector .task:last-child { border-bottom: 0; }
  .inspector .task .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--faint); flex: 0 0 6px; margin-top: 6px; }
  .inspector .task.done .dot { background: var(--ok); }
  .inspector .task.in_progress .dot { background: var(--warn); }
  .inspector .task-title { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .inspector .task-state { color: var(--faint); font-size: 10px; white-space: nowrap; }
  .chip { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--line); background: var(--panel); border-radius: 7px; padding: 1px 7px; color: var(--muted); font-size: 10px; font-family: "Cascadia Mono", Consolas, monospace; }
  .inspector pre { margin: 7px 0; padding: 8px; max-height: 150px; overflow: auto; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); color: var(--muted); font-family: "Cascadia Mono", Consolas, monospace; font-size: 10.5px; line-height: 1.5; white-space: pre-wrap; }
  .inspector .empty { color: var(--faint); font-size: 12px; padding: 10px 0; }
  .summary-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; margin-bottom: 8px; }
  .summary-cell { border: 1px solid var(--line); background: var(--panel); border-radius: 8px; padding: 6px 8px; }
  .summary-cell .k { display: block; color: var(--faint); font-size: 10px; }
  .summary-cell .v { display: block; font-size: 12px; font-weight: 600; }
  .summary-text { color: var(--muted); font-size: 11.5px; }
  .summary-text strong { color: var(--text); }
  .modal {
    display: none; position: fixed; inset: 0; z-index: 60;
    background: rgba(10, 16, 28, 0.42);
    align-items: center; justify-content: center; padding: 24px;
  }
  .modal.show { display: flex; }
  .modal-panel {
    width: min(920px, 100%); max-height: 86vh;
    display: flex; flex-direction: column;
    background: var(--panel); border: 1px solid var(--line); border-radius: 16px;
    box-shadow: 0 24px 80px rgba(10, 16, 28, 0.35);
    overflow: hidden;
  }
  .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--line); }
  .modal-head strong { font-size: 14px; }
  .modal-body { display: grid; grid-template-columns: 300px minmax(0, 1fr); min-height: 0; flex: 1; }
  .git-side { border-right: 1px solid var(--line); overflow: auto; padding: 10px 12px; }
  .git-main { overflow: auto; padding: 12px 14px; min-width: 0; background: var(--panel-soft); }
  .git-change { display: flex; align-items: center; gap: 7px; padding: 5px 4px; border-bottom: 1px solid var(--line); font-size: 11.5px; }
  .git-change:last-child { border-bottom: 0; }
  .git-status { width: 20px; flex: 0 0 20px; color: var(--warn); font-family: "Cascadia Mono", Consolas, monospace; font-size: 10px; }
  .git-path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); }
  .git-path.active { color: var(--text); }
  .mini-btn { border: 1px solid var(--line); background: var(--panel); color: var(--muted); border-radius: 6px; padding: 1px 5px; font-size: 10px; }
  .mini-btn:hover { color: var(--accent); border-color: var(--accent); }
  .git-side h3, .git-main h3 { margin: 4px 0 8px; font-size: 11px; color: var(--faint); font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
  .git-diff { margin: 0; padding: 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); color: var(--muted); font-family: "Cascadia Mono", Consolas, monospace; font-size: 10.5px; line-height: 1.5; white-space: pre-wrap; max-height: 44vh; overflow: auto; }
  .git-empty { color: var(--faint); font-size: 12px; padding: 10px 0; }
  .modal-foot { display: flex; gap: 8px; align-items: flex-end; padding: 11px 14px; border-top: 1px solid var(--line); }
  .modal-foot textarea {
    flex: 1; min-height: 36px; max-height: 90px; resize: vertical;
    border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px;
    background: var(--panel); color: var(--text); font-size: 12px; outline: none;
  }
  .modal-foot textarea:focus { border-color: var(--accent); }
  .primary-btn { border: 1px solid var(--accent); background: var(--accent); color: #fff; border-radius: 8px; padding: 6px 11px; font-size: 12px; font-weight: 600; }
  .primary-btn:hover { background: var(--accent-strong); }
  .primary-btn:disabled { opacity: 0.45; cursor: default; }
  .ghost-btn { border: 1px solid var(--line); background: transparent; color: var(--muted); border-radius: 8px; padding: 5px 9px; font-size: 11px; }
  .ghost-btn:hover { color: var(--accent); border-color: var(--accent); }
  .toast {
    position: fixed; left: 50%; bottom: 22px; transform: translateX(-50%) translateY(10px);
    background: var(--text); color: var(--panel); padding: 7px 13px; border-radius: 999px;
    font-size: 11px; opacity: 0; pointer-events: none; transition: opacity 0.2s ease, transform 0.2s ease; z-index: 80;
  }
  .toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
  .palette {
    display: none; position: fixed; inset: 0; z-index: 70;
    background: rgba(10, 16, 28, 0.35);
    align-items: flex-start; justify-content: center; padding: 14vh 20px 20px;
  }
  .palette.show { display: flex; }
  .palette-panel {
    width: min(600px, 100%); overflow: hidden;
    background: var(--panel); border: 1px solid var(--line); border-radius: 14px;
    box-shadow: 0 24px 80px rgba(10, 16, 28, 0.4);
  }
  .palette-input {
    width: 100%; border: 0; border-bottom: 1px solid var(--line);
    background: transparent; color: var(--text); outline: none;
    padding: 13px 16px; font-size: 14px;
  }
  .palette-list { max-height: 330px; overflow: auto; padding: 5px; }
  .palette-item {
    width: 100%; border: 0; background: transparent; color: var(--text);
    display: flex; align-items: center; gap: 9px; text-align: left;
    border-radius: 8px; padding: 8px 10px; font-size: 12px;
  }
  .palette-item:hover, .palette-item.active { background: var(--accent-soft); color: var(--accent); }
  .palette-item .kind { color: var(--faint); font-size: 10px; min-width: 42px; }
  .palette-empty { color: var(--faint); font-size: 12px; padding: 16px; text-align: center; }
  .backdrop { display: none; }
  .mobile-only { display: none; }
  @media (max-width: 1180px) {
    .app { grid-template-columns: 234px minmax(0, 1fr); }
    .inspector { position: fixed; top: 0; right: 0; bottom: 0; width: 310px; z-index: 30; transform: translateX(100%); transition: transform 0.2s ease; box-shadow: -12px 0 30px rgba(15, 23, 42, 0.16); }
    .inspector.open { transform: translateX(0); }
    .backdrop.show { display: block; position: fixed; inset: 0; background: rgba(15, 23, 42, 0.28); z-index: 20; }
    .inspector-toggle { display: grid; }
  }
  @media (max-width: 760px) {
    .app { grid-template-columns: 1fr; }
    .sidebar { position: fixed; top: 0; bottom: 0; left: 0; width: 280px; z-index: 40; transform: translateX(-100%); transition: transform 0.2s ease; }
    .sidebar.open { transform: translateX(0); }
    .mobile-menu { display: grid; }
    .chat-head { padding: 11px 14px; }
    .messages { padding: 16px 14px 8px; }
    .composer { padding: 8px 14px 14px; }
    .msg-main { max-width: 92%; }
    .tool-card { margin-left: 0; max-width: 100%; }
    .chat-title p { display: none; }
    .actions .status { display: none; }
    .mobile-only { display: grid; }
  }
  @media (prefers-reduced-motion: reduce) {
    * { animation: none !important; transition: none !important; }
  }
</style>
</head>
<body>
<div class="app">
  <aside class="sidebar" id="sidebar">
    <div class="brand">
      <div class="logo">π</div>
      <div class="brand-text"><strong>Pi</strong><span>workbench</span></div>
    </div>
    <button class="new-chat" id="new-chat" type="button"><span style="font-size:16px;line-height:1">+</span> 新会话</button>

    <div class="side-nav">
      <button class="side-nav-item active" type="button"><span class="side-icon">⌂</span>工作台</button>
      <button class="side-nav-item" id="side-git" type="button"><span class="side-icon">⑂</span>仓库管理</button>
    </div>

    <div class="workspace-head">
      <span>工作区</span>
      <div class="workspace-actions">
        <button class="mini-icon" id="workspace-search" type="button" aria-label="搜索会话">⌕</button>
        <button class="mini-icon" id="workspace-new" type="button" aria-label="新建会话">+</button>
      </div>
    </div>
    <div class="workspace-path" id="side-cwd"></div>
    <div class="search"><input id="search" type="search" placeholder="搜索会话" aria-label="搜索对话"></div>
    <div class="conv-list" id="conversations"></div>
    <div class="sidebar-user">
      <div class="user-avatar">P</div>
      <div class="user-main"><strong>本地用户</strong><span id="side-model">正在连接…</span></div>
    </div>
  </aside>

  <main class="chat">
    <header class="chat-head">
      <button class="icon-btn mobile-menu" id="menu" type="button" aria-label="打开会话列表">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
      </button>
      <div class="chat-title">
        <h1 id="session-title">新对话</h1>
        <p id="session-meta"></p>
      </div>
      <div class="actions">
        <span class="status" id="status"><i></i><span>连接中</span></span>
        <button class="icon-btn" id="rename" type="button" aria-label="重命名会话" title="重命名会话">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
        </button>
        <button class="icon-btn" id="palette-open" type="button" aria-label="命令面板" title="命令面板 (Ctrl+K)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/></svg>
        </button>
        <button class="icon-btn" id="theme" type="button" aria-label="切换主题" title="切换主题">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>
        </button>
        <button class="icon-btn inspector-toggle" id="inspector-toggle" type="button" aria-label="上下文面板" title="上下文面板">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg>
        </button>
      </div>
    </header>

    <div class="chat-tabs" id="chat-tabs">
      <button class="chat-tab active" data-view="chat" type="button">对话</button>
      <button class="chat-tab" data-view="trajectory" type="button">工具</button>
      <span class="view-meta" id="view-meta"></span>
    </div>

    <div class="approval-notice" id="approval-notice">Pi 正在终端等待确认，请在 Pi 终端选择允许或拒绝。</div>

    <div class="messages" id="messages">
      <div class="messages-inner" id="messages-inner"></div>
    </div>
    <div class="trajectory" id="trajectory" hidden></div>

    <div class="composer">
      <div class="composer-inner">
        <p class="error-banner" id="error-banner" role="status"></p>
        <div class="composer-box">
          <div class="file-chips" id="file-chips"></div>
          <div class="file-menu" id="file-menu"></div>
          <div class="file-menu" id="command-menu"></div>
          <textarea id="input" rows="1" placeholder="发消息或创建任务，/ 调用指令，@ 文件或对话" aria-label="消息"></textarea>
          <div class="composer-controls">
            <div class="composer-left">
              <button class="round-btn" id="attach" type="button" aria-label="附件" title="上传图片">+</button>
            </div>
            <div class="composer-right">
              <select id="model-select" class="bare-select" aria-label="模型"></select>
              <select id="thinking-select" class="bare-select" aria-label="思考强度"></select>
              <button class="send-circle" id="send" type="button" aria-label="发送">↑</button>
              <button class="stop-circle" id="stop" type="button" aria-label="停止" hidden>■</button>
            </div>
          </div>
        </div>
        <input type="file" id="image-input" accept="image/*" multiple hidden>
        <div class="chat-stats">
          <span id="stat-turns">0 轮</span>
          <span id="stat-tokens"></span>
          <span id="stat-context"></span>
        </div>
      </div>
    </div>
  </main>

  <aside class="inspector" id="inspector">
    <div class="inspector-head">
      <strong>上下文</strong>
      <button class="icon-btn" id="inspector-close" type="button" aria-label="关闭上下文面板">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button>
    </div>
    <nav class="tabs" id="tabs">
      <button class="tab active" data-tab="tasks" type="button">任务</button>
      <button class="tab" data-tab="usage" type="button">用量</button>
      <button class="tab" data-tab="repo" type="button">仓库</button>
      <button class="tab" data-tab="summary" type="button">摘要</button>
    </nav>
    <div class="inspector-body" id="inspector-body"></div>
  </aside>
  <div class="backdrop" id="backdrop"></div>
</div>

<div class="modal" id="git-modal">
  <div class="modal-panel">
    <div class="modal-head">
      <strong>仓库管理</strong>
      <button class="icon-btn" id="git-close" type="button" aria-label="关闭仓库管理">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button>
    </div>
    <div class="modal-body">
      <div class="git-side" id="git-side"></div>
      <div class="git-main" id="git-main"></div>
    </div>
    <div class="modal-foot">
      <textarea id="commit-message" rows="1" placeholder="提交信息"></textarea>
      <button class="ghost-btn" id="git-review" type="button">让 Pi 审查</button>
      <button class="primary-btn" id="git-commit" type="button">提交</button>
    </div>
  </div>
</div>
<div class="toast" id="toast"></div>
<div class="palette" id="palette">
  <div class="palette-panel">
    <input class="palette-input" id="palette-input" placeholder="搜索操作、模型、会话…" aria-label="命令面板">
    <div class="palette-list" id="palette-list"></div>
  </div>
</div>

<script>
(function () {
  var token = new URLSearchParams(window.location.search).get("token") || "";
  var chat = null;
  var activeTab = "tasks";
  var filter = "";
  var messageKey = "";
  var inspectorKey = "";
  var conversationKey = "";
  var sending = false;
  var selectedFiles = [];
  var selectedImages = [];
  var activeView = "chat";
  var fileResults = [];
  var fileMenuIndex = 0;
  var fileMenuOpen = false;
  var fileQueryTimer = null;
  var commandMenuOpen = false;
  var commandResults = [];
  var commandIndex = 0;
  var gitState = { repo: null, path: "", staged: false, diff: "", loading: false, message: "" };
  var autoGit = new URLSearchParams(window.location.search).get("git") === "1";
  var autoGitOpened = false;
  var autoPalette = new URLSearchParams(window.location.search).get("palette") === "1";
  var autoPaletteOpened = false;
  var paletteOpen = false;
  var paletteItems = [];
  var paletteIndex = 0;

  function byId(id) { return document.getElementById(id); }
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function num(value) { var n = Number(value); return Number.isFinite(n) ? n : 0; }
  function fmt(value) {
    var n = num(value);
    if (n < 1000) return String(Math.round(n));
    if (n < 1000000) return (n / 1000).toFixed(1) + "K";
    return (n / 1000000).toFixed(1) + "M";
  }
  function money(value) { return "$" + num(value).toFixed(3); }
  function timeAgo(iso) {
    if (!iso) return "";
    var then = new Date(iso).getTime();
    if (!Number.isFinite(then)) return "";
    var diff = Date.now() - then;
    if (diff < 60000) return "刚刚";
    if (diff < 3600000) return Math.floor(diff / 60000) + " 分钟前";
    if (diff < 86400000) return Math.floor(diff / 3600000) + " 小时前";
    return new Date(then).toLocaleDateString();
  }
  function clock(iso) {
    if (!iso) return "";
    var date = new Date(iso);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  function showError(message) {
    var banner = byId("error-banner");
    banner.textContent = message;
    banner.classList.add("show");
  }
  function clearError() { byId("error-banner").classList.remove("show"); }
  function toast(message) {
    var node = byId("toast");
    node.textContent = message;
    node.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { node.classList.remove("show"); }, 2200);
  }

  function copyText(text) {
    if (!text) { toast("没有可复制的内容"); return; }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { toast("已复制"); }).catch(function () { toast("复制失败"); });
      return;
    }
    var area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    try { document.execCommand("copy"); toast("已复制"); } catch (error) { toast("复制失败"); }
    document.body.removeChild(area);
  }

  function paletteEntries() {
    var entries = [];
    entries.push({ kind: "操作", label: "新建对话", run: function () { byId("new-chat").click(); } });
    entries.push({ kind: "操作", label: "重命名当前对话", run: function () { byId("rename").click(); } });
    entries.push({ kind: "操作", label: "打开仓库管理", run: openGitModal });
    entries.push({ kind: "操作", label: "切换浅色/深色", run: function () { byId("theme").click(); } });
    entries.push({ kind: "操作", label: "刷新", run: load });
    if (chat && chat.settings) {
      chat.settings.models.forEach(function (model) {
        entries.push({
          kind: "模型",
          label: "使用 " + model.name + " · " + model.provider,
          run: function () {
            post({ action: "set_model", provider: model.provider, id: model.id }).then(function () { toast("已切换模型"); });
          },
        });
      });
      var labels = { off: "关闭", minimal: "极低", low: "低", medium: "中", high: "高", xhigh: "极高", max: "最高" };
      chat.settings.thinkingLevels.forEach(function (level) {
        entries.push({
          kind: "思考",
          label: "思考强度：" + (labels[level] || level),
          run: function () { post({ action: "set_thinking", level: level }).then(function () { toast("已更新思考强度"); }); },
        });
      });
    }
    if (chat) {
      chat.conversations.forEach(function (conversation) {
        if (conversation.current) return;
        entries.push({
          kind: "会话",
          label: "切换到 " + conversation.name,
          run: function () { post({ action: "switch", path: conversation.path }); },
        });
      });
      var lastAssistant = [...chat.messages].reverse().find(function (message) { return message.role === "assistant" && message.text; });
      if (lastAssistant) {
        entries.push({ kind: "操作", label: "复制最后一条回复", run: function () { copyText(lastAssistant.text); } });
      }
    }
    return entries;
  }

  function renderPalette() {
    var query = byId("palette-input").value.trim().toLowerCase();
    var list = byId("palette-list");
    clear(list);
    var all = paletteEntries();
    paletteItems = all.filter(function (entry) { return !query || entry.label.toLowerCase().includes(query); });
    if (!paletteItems.length) {
      list.appendChild(el("div", "palette-empty", "没有匹配项"));
      return;
    }
    if (paletteIndex >= paletteItems.length) paletteIndex = 0;
    paletteItems.forEach(function (entry, index) {
      var row = el("button", "palette-item" + (index === paletteIndex ? " active" : ""));
      row.type = "button";
      row.appendChild(el("span", "kind", entry.kind));
      row.appendChild(el("span", "", entry.label));
      row.addEventListener("mouseenter", function () { paletteIndex = index; });
      row.addEventListener("click", function () { closePalette(); entry.run(); });
      list.appendChild(row);
    });
  }

  function openPalette() {
    paletteOpen = true;
    paletteIndex = 0;
    byId("palette").classList.add("show");
    byId("palette-input").value = "";
    renderPalette();
    byId("palette-input").focus();
  }

  function closePalette() {
    paletteOpen = false;
    byId("palette").classList.remove("show");
  }

  function renderSettings() {
    var settings = chat && chat.settings;
    if (!settings) return;
    var key = JSON.stringify([settings.model, settings.models, settings.thinkingLevels]);
    var modelSelect = byId("model-select");
    var thinkingSelect = byId("thinking-select");
    if (key !== renderSettings.lastKey) {
      renderSettings.lastKey = key;
      clear(modelSelect);
      var models = settings.models || [];
      var found = false;
      models.forEach(function (model) {
        var value = model.provider + "|" + model.id;
        if (model.provider === settings.model.provider && model.id === settings.model.id) found = true;
        var option = el("option", "", model.name);
        option.value = value;
        option.title = model.provider;
        modelSelect.appendChild(option);
      });
      if (!found && settings.model.id) {
        var current = el("option", "", settings.model.name);
        current.value = settings.model.provider + "|" + settings.model.id;
        current.title = settings.model.provider;
        modelSelect.appendChild(current);
      }
      clear(thinkingSelect);
      var labels = { off: "关闭", minimal: "极低", low: "低", medium: "中", high: "高", xhigh: "极高", max: "最高" };
      (settings.thinkingLevels || []).forEach(function (level) {
        var option = el("option", "", labels[level] || level);
        option.value = level;
        thinkingSelect.appendChild(option);
      });
    }
    modelSelect.value = settings.model.provider + "|" + settings.model.id;
    thinkingSelect.value = settings.thinkingLevel;
    modelSelect.disabled = chat.busy;
    thinkingSelect.disabled = chat.busy;
  }

  function appendInline(parent, text) {
    var pattern = /(\*\*[^*]+\*\*|\x60[^\x60]+\x60|\[[^\]]+\]\([^)]+\))/g;
    var last = 0;
    var match;
    while ((match = pattern.exec(text)) !== null) {
      if (match.index > last) parent.appendChild(document.createTextNode(text.slice(last, match.index)));
      var token = match[0];
      if (token.slice(0, 2) === "**") parent.appendChild(el("strong", "", token.slice(2, -2)));
      else if (token[0] === "\x60") parent.appendChild(el("code", "", token.slice(1, -1)));
      else {
        var linkText = token.slice(1, token.indexOf("]"));
        var linkUrl = token.slice(token.indexOf("(") + 1, -1);
        if (/^https?:\/\//i.test(linkUrl)) {
          var link = el("a", "", linkText);
          link.href = linkUrl;
          link.target = "_blank";
          link.rel = "noreferrer";
          parent.appendChild(link);
        } else parent.appendChild(document.createTextNode(linkText));
      }
      last = match.index + token.length;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
  }

  function appendMarkdown(parent, text) {
    var fence = new RegExp("\\x60\\x60\\x60([\\w-]*)\\n([\\s\\S]*?)\\x60\\x60\\x60", "g");
    var last = 0;
    var match;
    while ((match = fence.exec(text)) !== null) {
      if (match.index > last) appendMarkdownText(parent, text.slice(last, match.index));
      var pre = el("pre", "", match[2]);
      if (match[1]) pre.setAttribute("data-language", match[1]);
      parent.appendChild(pre);
      last = match.index + match[0].length;
    }
    if (last < text.length) appendMarkdownText(parent, text.slice(last));
  }

  function appendMarkdownText(parent, text) {
    var lines = text.split(/\r?\n/);
    var list = null;
    lines.forEach(function (line) {
      var trimmed = line.trim();
      if (!trimmed) { list = null; return; }
      if (/^#{1,3}\s+/.test(trimmed)) {
        list = null;
        parent.appendChild(el("h3", "", trimmed.replace(/^#{1,3}\s+/, "")));
        return;
      }
      if (/^[-*]\s+/.test(trimmed)) {
        if (!list) { list = el("ul"); parent.appendChild(list); }
        var item = el("li");
        appendInline(item, trimmed.replace(/^[-*]\s+/, ""));
        list.appendChild(item);
        return;
      }
      list = null;
      var paragraph = el("p");
      appendInline(paragraph, trimmed);
      parent.appendChild(paragraph);
    });
  }

  function renderConversations() {
    var box = byId("conversations");
    var list = chat ? chat.conversations : [];
    var filtered = list.filter(function (conversation) {
      if (!filter) return true;
      return (conversation.name + " " + conversation.preview).toLowerCase().indexOf(filter.toLowerCase()) >= 0;
    });
    var key = JSON.stringify(filtered.map(function (c) { return [c.id, c.name, c.preview, c.current, c.updatedAt]; }));
    if (key === conversationKey) return;
    conversationKey = key;
    clear(box);
    if (!filtered.length) {
      box.appendChild(el("div", "empty", filter ? "没有匹配的对话" : "还没有对话"));
      return;
    }
    var lastGroup = "";
    filtered.forEach(function (conversation) {
      var updated = new Date(conversation.updatedAt);
      var now = new Date();
      var sameDay = updated.toDateString() === now.toDateString();
      var yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      var group = sameDay ? "今天" : updated.toDateString() === yesterday.toDateString() ? "昨天" : "更早";
      if (group !== lastGroup) {
        box.appendChild(el("div", "conv-group", group));
        lastGroup = group;
      }
      var button = el("button", "conv" + (conversation.current ? " active" : ""));
      button.type = "button";
      var name = el("div", "conv-name");
      if (conversation.current) name.appendChild(el("span", "dot"));
      name.appendChild(el("span", "", conversation.name || "新对话"));
      button.appendChild(name);
      if (conversation.preview) button.appendChild(el("div", "conv-preview", conversation.preview));
      button.appendChild(el("div", "conv-time", timeAgo(conversation.updatedAt)));
      button.addEventListener("click", function () {
        closeOverlays();
        if (!chat || chat.busy || conversation.current) return;
        post({ action: "switch", path: conversation.path });
      });
      box.appendChild(button);
    });
  }

  function renderHeader() {
    var current = chat.current || {};
    var model = chat.state && chat.state.usage ? chat.state.usage.model : "";
    byId("session-title").textContent = current.name || "新对话";
    byId("session-meta").textContent = [model, (chat.messages || []).length + " 条消息", chat.state ? chat.state.cwd : ""].filter(Boolean).join(" · ");
    byId("side-model").textContent = model || "未选择模型";
    byId("side-cwd").textContent = chat.state ? chat.state.cwd : "";
    var status = byId("status");
    var waiting = (chat.status || "").indexOf("确认") >= 0;
    status.className = "status" + (chat.busy ? " busy" : "") + (waiting ? " waiting" : "");
    status.lastChild.textContent = chat.status || (chat.busy ? "工作中" : "空闲");
    byId("approval-notice").classList.toggle("show", waiting);
    byId("new-chat").disabled = chat.busy;
    byId("stop").hidden = !chat.busy;
    renderStats();
  }

  function renderStats() {
    var stats = chat && chat.stats;
    if (!stats) return;
    var rate = stats.tokensPerSecond === null || stats.tokensPerSecond === undefined ? "—" : Math.round(stats.tokensPerSecond) + " tok/s";
    byId("stat-turns").textContent = stats.turns + " 轮 " + stats.steps + " 步 · " + rate;
    var cache = stats.cacheHitPercent === null || stats.cacheHitPercent === undefined ? "—" : Math.round(stats.cacheHitPercent) + "%";
    byId("stat-tokens").textContent = fmt(stats.totalTokens) + " tok · " + money(stats.cost) + " · 缓存命中 " + cache;
    var context = stats.contextPercent === null || stats.contextPercent === undefined ? "—" : Math.round(stats.contextPercent) + "%";
    byId("stat-context").textContent = context;
  }

  function renderMessages() {
    var box = byId("messages-inner");
    var list = chat.messages || [];
    var key = JSON.stringify(list.map(function (m) { return [m.id, m.role, m.text, m.toolName, m.toolCalls, m.isError, m.streaming]; })) + "|" + chat.busy;
    if (key === messageKey) return;
    messageKey = key;
    var scroller = byId("messages");
    var atBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 90;
    var wasEmpty = !box.childNodes.length;
    clear(box);
    if (!list.length) {
      var empty = el("div", "empty-chat");
      empty.appendChild(el("div", "big-logo", "π"));
      empty.appendChild(el("h2", "", "开始一段对话"));
      empty.appendChild(el("p", "", "这里是当前 Pi 会话。可以让 Pi 读代码、改文件、跑命令，右侧面板会同步任务、用量和仓库状态。"));
      var suggestions = el("div", "suggestions");
      ["看看当前任务", "解释这个仓库", "跑一下测试"].forEach(function (text) {
        var suggestion = el("button", "suggestion", text);
        suggestion.type = "button";
        suggestion.addEventListener("click", function () { sendText(text); });
        suggestions.appendChild(suggestion);
      });
      empty.appendChild(suggestions);
      box.appendChild(empty);
    } else {
      list.forEach(function (message, messageIndex) {
        if (message.role === "system") {
          box.appendChild(el("div", "msg system", message.text));
          return;
        }
        if (message.role === "tool") {
          var details = el("details", "tool-card" + (message.isError ? " error" : ""));
          var summary = el("summary");
          summary.appendChild(el("span", "", "⚙"));
          summary.appendChild(el("span", "tool-name", message.toolName || "tool"));
          summary.appendChild(el("span", "tool-status", message.isError ? "失败" : "完成"));
          details.appendChild(summary);
          details.appendChild(el("pre", "", message.text || "工具执行完成"));
          (message.images || []).forEach(function (source) {
            var image = el("img", "msg-image");
            image.src = source;
            image.alt = "工具图片";
            details.appendChild(image);
          });
          if (message.isError) details.open = true;
          box.appendChild(details);
          return;
        }
        if (!message.text && !message.streaming) return;
        var row = el("div", "msg " + message.role);
        if (message.role === "assistant") row.appendChild(el("div", "avatar", "π"));
        var main = el("div", "msg-main");
        var bubble = el("div", "bubble");
        if (message.text) appendMarkdown(bubble, message.text);
        if (message.streaming) bubble.appendChild(el("span", "cursor"));
        if (message.toolCalls && message.toolCalls.length) {
          var chips = el("div", "tool-chips");
          message.toolCalls.forEach(function (name) { chips.appendChild(el("span", "tool-chip", "⚙ " + name)); });
          bubble.appendChild(chips);
        }
        if (message.files && message.files.length) {
          var fileChips = el("div", "file-chips");
          fileChips.style.padding = "5px 0 0";
          message.files.forEach(function (path) { fileChips.appendChild(el("span", "file-chip", path)); });
          bubble.appendChild(fileChips);
        }
        if (message.images && message.images.length) {
          message.images.forEach(function (source) {
            var image = el("img", "msg-image");
            image.src = source;
            image.alt = "消息图片";
            image.loading = "lazy";
            bubble.appendChild(image);
          });
        }
        main.appendChild(bubble);
        main.appendChild(el("div", "msg-meta", clock(message.timestamp)));
        var actions = el("div", "msg-actions");
        var copy = el("button", "msg-action", "复制");
        copy.type = "button";
        copy.addEventListener("click", function () { copyText(message.text); });
        actions.appendChild(copy);
        if (message.role === "user") {
          var edit = el("button", "msg-action", "编辑");
          edit.type = "button";
          edit.addEventListener("click", function () {
            byId("input").value = message.text || "";
            selectedFiles = (message.files || []).slice();
            renderFileChips();
            autoSize();
            byId("input").focus();
          });
          actions.appendChild(edit);
        } else if (message.role === "assistant") {
          var retry = el("button", "msg-action", "重试");
          retry.type = "button";
          retry.addEventListener("click", function () {
            for (var index = messageIndex - 1; index >= 0; index -= 1) {
              if (list[index].role === "user") {
                sendText(list[index].text, list[index].files);
                return;
              }
            }
          });
          actions.appendChild(retry);
        }
        main.appendChild(actions);
        row.appendChild(main);
        box.appendChild(row);
      });
    }
    if (wasEmpty || atBottom || (chat.busy && list.length)) scroller.scrollTop = scroller.scrollHeight;
  }

  function renderInspector() {
    var state = chat.state;
    var key = activeTab + "|" + JSON.stringify(state) + "|" + JSON.stringify(chat.lastScreenshot || null);
    if (key === inspectorKey) return;
    inspectorKey = key;
    var box = byId("inspector-body");
    clear(box);
    if (!state) { box.appendChild(el("div", "empty", "等待状态数据…")); return; }

    if (chat.lastScreenshot) {
      var shot = chat.lastScreenshot;
      var shotUrl = "/api/evidence?token=" + encodeURIComponent(token) + "&path=" + encodeURIComponent(shot.path);
      var link = el("a");
      link.href = shotUrl;
      link.target = "_blank";
      link.rel = "noreferrer";
      var image = el("img", "evidence-thumb");
      image.src = shotUrl;
      image.alt = "最近截图";
      link.appendChild(image);
      box.appendChild(link);
      box.appendChild(el("div", "evidence-meta", "图 " + shot.number + " · " + shot.windowTitle + " · " + new Date(shot.capturedAt).toLocaleTimeString()));
      box.appendChild(el("div", "evidence-meta", shot.command));
    }

    if (activeTab === "tasks") {
      var tasks = state.tasks || { available: false, tasks: [], progress: null };
      if (!tasks.available) { box.appendChild(el("div", "empty", tasks.note || "任务扩展未加载")); return; }
      var progress = tasks.progress;
      if (progress) {
        var title = el("h3", "", "进度");
        box.appendChild(title);
        var kv = el("div", "kv");
        kv.appendChild(el("span", "k", progress.currentStageLabel));
        kv.appendChild(el("span", "v", Math.round(num(progress.percent)) + "%"));
        box.appendChild(kv);
        var bar = el("div", "bar ok");
        var fill = el("i"); fill.style.width = Math.max(0, Math.min(100, num(progress.percent))) + "%";
        bar.appendChild(fill); box.appendChild(bar);
      }
      box.appendChild(el("h3", "", "任务"));
      if (!tasks.tasks.length) { box.appendChild(el("div", "empty", "暂无任务")); return; }
      tasks.tasks.slice(0, 8).forEach(function (task) {
        var row = el("div", "task " + task.status);
        row.appendChild(el("span", "dot"));
        var main = el("div", "task-title", task.title);
        row.appendChild(main);
        row.appendChild(el("span", "task-state", task.verified ? "已验收" : task.status === "done" ? "完成" : task.status === "in_progress" ? "进行中" : "待开始"));
        box.appendChild(row);
      });
      return;
    }

    if (activeTab === "usage") {
      var usage = state.usage || {};
      box.appendChild(el("h3", "", "用量"));
      [["模型", usage.model || "—"], ["输入", fmt(usage.input)], ["输出", fmt(usage.output)], ["费用", money(usage.cost)], ["上下文", fmt(usage.contextTokens) + " / " + fmt(usage.contextWindow)]].forEach(function (pair) {
        var kv = el("div", "kv");
        kv.appendChild(el("span", "k", pair[0]));
        kv.appendChild(el("span", "v", pair[1]));
        box.appendChild(kv);
      });
      if (usage.contextPercent !== null && usage.contextPercent !== undefined) {
        var ctxBar = el("div", "bar " + (num(usage.contextPercent) >= 90 ? "danger" : num(usage.contextPercent) >= 75 ? "warn" : "ok"));
        var ctxFill = el("i"); ctxFill.style.width = Math.max(0, Math.min(100, num(usage.contextPercent))) + "%";
        ctxBar.appendChild(ctxFill); box.appendChild(ctxBar);
        box.appendChild(el("div", "empty", num(usage.contextPercent).toFixed(2) + "% 已使用"));
      }
      return;
    }

    if (activeTab === "repo") {
      var repo = state.repo || { available: false, changes: [], recent: [], diffStat: "" };
      if (!repo.available) { box.appendChild(el("div", "empty", repo.reason || "当前目录不是 Git 仓库")); return; }
      box.appendChild(el("h3", "", "仓库"));
      var manage = el("button", "ghost-btn", "管理提交与查看 diff");
      manage.type = "button";
      manage.style.marginBottom = "8px";
      manage.addEventListener("click", openGitModal);
      box.appendChild(manage);
      var chips = el("div"); chips.style.display = "flex"; chips.style.gap = "6px"; chips.style.flexWrap = "wrap"; chips.style.marginBottom = "8px";
      chips.appendChild(el("span", "chip", repo.branch || "—"));
      chips.appendChild(el("span", "chip", repo.changes.length + " 处改动"));
      box.appendChild(chips);
      repo.changes.slice(0, 8).forEach(function (change) {
        var row = el("div", "kv");
        row.appendChild(el("span", "k", change.status));
        row.appendChild(el("span", "v", change.path));
        box.appendChild(row);
      });
      if (repo.diffStat) box.appendChild(el("pre", "", repo.diffStat));
      if (repo.recent && repo.recent.length) box.appendChild(el("pre", "", repo.recent.join("\n")));
      return;
    }

    var summary = (state.tasks && state.tasks.summary) || null;
    if (!summary) { box.appendChild(el("div", "empty", "暂无摘要")); return; }
    box.appendChild(el("h3", "", "摘要"));
    var grid = el("div", "summary-grid");
    [["阶段", summary.currentStageLabel || "—"], ["耗时", summary.elapsedText || "—"], ["已完成", String((summary.completedTasks || []).length)], ["待完成", String((summary.pendingTasks || []).length)]].forEach(function (pair) {
      var cell = el("div", "summary-cell");
      cell.appendChild(el("span", "k", pair[0]));
      cell.appendChild(el("span", "v", pair[1]));
      grid.appendChild(cell);
    });
    box.appendChild(grid);
    if (summary.markdown) {
      var text = el("div", "summary-text");
      appendMarkdown(text, summary.markdown);
      box.appendChild(text);
    }
  }

  function renderTrajectory() {
    var box = byId("trajectory");
    clear(box);
    var inner = el("div", "trajectory-inner");
    var steps = [];
    (chat.messages || []).forEach(function (message) {
      if (message.role === "user") steps.push({ title: "用户输入", detail: message.text || "[文件/图片]" });
      if (message.role === "assistant") {
        if (message.toolCalls && message.toolCalls.length) steps.push({ title: "调用工具", detail: message.toolCalls.join(", ") });
        else if (message.text) steps.push({ title: "模型回复", detail: message.text });
      }
      if (message.role === "tool") steps.push({ title: "工具结果 · " + (message.toolName || "tool"), detail: message.text || "" });
    });
    if (!steps.length) {
      inner.appendChild(el("div", "trajectory-empty", "还没有可展示的步骤"));
    } else {
      steps.forEach(function (step, index) {
        var row = el("div", "trajectory-step");
        row.appendChild(el("span", "trajectory-index", String(index + 1).padStart(2, "0")));
        var body = el("div", "trajectory-body");
        body.appendChild(el("div", "trajectory-title", step.title));
        body.appendChild(el("div", "trajectory-detail", step.detail || ""));
        row.appendChild(body);
        inner.appendChild(row);
      });
    }
    box.appendChild(inner);
    byId("view-meta").textContent = steps.length + " 个步骤";
  }

  function setView(view) {
    activeView = view;
    Array.prototype.forEach.call(byId("chat-tabs").querySelectorAll("[data-view]"), function (tab) {
      tab.classList.toggle("active", tab.dataset.view === view);
    });
    byId("messages").hidden = view !== "chat";
    byId("trajectory").hidden = view !== "trajectory";
    document.querySelector(".composer").hidden = view !== "chat";
    if (view === "chat") {
      byId("view-meta").textContent = chat && chat.settings ? chat.settings.model.name : "";
      renderMessages();
    } else {
      renderTrajectory();
    }
  }

  function renderChat(data) {
    chat = data;
    clearError();
    renderHeader();
    renderSettings();
    renderConversations();
    renderMessages();
    renderInspector();
    if (activeView === "trajectory") renderTrajectory();
    else if (chat.settings) byId("view-meta").textContent = chat.settings.model.name;
    if (autoGit && !autoGitOpened) {
      autoGitOpened = true;
      setTimeout(openGitModal, 400);
    }
    if (autoPalette && !autoPaletteOpened) {
      autoPaletteOpened = true;
      setTimeout(openPalette, 500);
    }
  }

  async function load() {
    if (!token) { showError("缺少访问令牌，请使用 /workbench 输出的地址打开。"); return; }
    try {
      var response = await fetch("/api/chat?token=" + encodeURIComponent(token), { cache: "no-store" });
      if (!response.ok) {
        var text = await response.text();
        throw new Error(text || ("HTTP " + response.status));
      }
      renderChat(await response.json());
    } catch (error) {
      showError("连接失败：" + error.message);
    }
  }

  async function post(action) {
    if (!token) return;
    if (action.action === "new" || action.action === "switch") {
      selectedFiles = [];
      selectedImages = [];
      renderFileChips();
    }
    try {
      var response = await fetch("/api/chat?token=" + encodeURIComponent(token), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action),
      });
      var data = await response.json();
      if (!response.ok) throw new Error(data.error || ("HTTP " + response.status));
      if (data.chat) renderChat(data.chat);
      else setTimeout(load, 700);
    } catch (error) {
      showError(error.message);
    }
  }

  function autoSize() {
    var input = byId("input");
    input.style.height = "auto";
    input.style.height = Math.min(180, input.scrollHeight) + "px";
  }

  function sendText(text, forcedFiles) {
    text = (text || "").trim();
    var files = (forcedFiles || selectedFiles).slice();
    var images = selectedImages.map(function (image) { return { data: image.data, mimeType: image.mimeType }; });
    if (!text && files.length) text = "请参考这些文件。";
    if (!text && images.length) text = "请看这些图片。";
    if (!text || sending) return;
    sending = true;
    byId("send").disabled = true;
    var input = byId("input");
    if (text === input.value.trim()) { input.value = ""; autoSize(); }
    selectedFiles = [];
    selectedImages = [];
    renderFileChips();
    closeFileMenu();
    closeCommandMenu();
    post({ action: "send", text: text, files: files.length ? files : undefined, images: images.length ? images : undefined }).finally(function () {
      sending = false;
      byId("send").disabled = false;
      input.focus();
    });
  }

  function imageFromDataUrl(source) {
    var match = /^data:([^;]+);base64,(.*)$/.exec(source);
    if (!match) return null;
    return { preview: source, data: match[2], mimeType: match[1] };
  }

  function addImageFiles(fileList) {
    Array.prototype.forEach.call(fileList || [], function (file) {
      if (!file || !/^image\//.test(file.type)) return;
      if (selectedImages.length >= 4) return;
      var reader = new FileReader();
      reader.onload = function () {
        var image = imageFromDataUrl(String(reader.result || ""));
        if (image) { selectedImages.push(image); renderFileChips(); }
      };
      reader.readAsDataURL(file);
    });
  }

  function renderFileChips() {
    var box = byId("file-chips");
    clear(box);
    selectedFiles.forEach(function (path, index) {
      var chip = el("span", "file-chip", path);
      var remove = el("button", "", "×");
      remove.type = "button";
      remove.title = "移除引用";
      remove.addEventListener("click", function () {
        selectedFiles.splice(index, 1);
        renderFileChips();
      });
      chip.appendChild(remove);
      box.appendChild(chip);
    });
    selectedImages.forEach(function (image, index) {
      var chip = el("span", "file-chip", "图片 " + (index + 1));
      var preview = el("img", "image-chip");
      preview.src = image.preview;
      preview.alt = "待发送图片";
      chip.insertBefore(preview, chip.firstChild);
      var remove = el("button", "", "×");
      remove.type = "button";
      remove.title = "移除图片";
      remove.addEventListener("click", function () {
        selectedImages.splice(index, 1);
        renderFileChips();
      });
      chip.appendChild(remove);
      box.appendChild(chip);
    });
  }

  function closeFileMenu() {
    fileMenuOpen = false;
    fileResults = [];
    fileMenuIndex = 0;
    byId("file-menu").classList.remove("show");
    clear(byId("file-menu"));
  }

  function closeCommandMenu() {
    commandMenuOpen = false;
    commandResults = [];
    commandIndex = 0;
    byId("command-menu").classList.remove("show");
    clear(byId("command-menu"));
  }

  function renderCommandMenu() {
    var menu = byId("command-menu");
    clear(menu);
    if (!commandMenuOpen) return;
    if (!commandResults.length) {
      menu.appendChild(el("div", "git-empty", "没有匹配的命令"));
      return;
    }
    commandResults.forEach(function (command, index) {
      var option = el("button", "file-option" + (index === commandIndex ? " active" : ""));
      option.type = "button";
      option.appendChild(el("span", "name", "/" + command.name));
      option.appendChild(el("span", "path", command.description || ""));
      option.addEventListener("mousedown", function (event) {
        event.preventDefault();
        chooseCommand(command);
      });
      menu.appendChild(option);
    });
    menu.classList.add("show");
  }

  function chooseCommand(command) {
    var input = byId("input");
    var position = input.selectionStart;
    var before = input.value.slice(0, position);
    var after = input.value.slice(position);
    var at = before.lastIndexOf("/");
    input.value = (at >= 0 ? before.slice(0, at) : before) + "/" + command.name + " " + after;
    closeCommandMenu();
    autoSize();
    input.focus();
  }

  function updateCommandMenu() {
    var input = byId("input");
    var before = input.value.slice(0, input.selectionStart);
    var match = before.match(/(?:^|\s)\/([^\s/]*)$/);
    if (!match || !chat || !chat.settings) { closeCommandMenu(); return; }
    closeFileMenu();
    var query = match[1].toLowerCase();
    commandMenuOpen = true;
    commandIndex = 0;
    commandResults = (chat.settings.commands || [])
      .filter(function (command) {
        return !query || (command.name + " " + (command.description || "")).toLowerCase().includes(query);
      })
      .slice(0, 12);
    renderCommandMenu();
  }

  function renderFileMenu() {
    var menu = byId("file-menu");
    clear(menu);
    if (!fileMenuOpen) return;
    if (!fileResults.length) {
      menu.appendChild(el("div", "git-empty", "没有匹配的文件"));
      return;
    }
    fileResults.forEach(function (file, index) {
      var option = el("button", "file-option" + (index === fileMenuIndex ? " active" : ""));
      option.type = "button";
      option.appendChild(el("span", "name", file.name));
      option.appendChild(el("span", "path", file.path));
      option.addEventListener("mousedown", function (event) {
        event.preventDefault();
        chooseFile(file);
      });
      menu.appendChild(option);
    });
    menu.classList.add("show");
  }

  function chooseFile(file) {
    var input = byId("input");
    var position = input.selectionStart;
    var before = input.value.slice(0, position);
    var at = before.lastIndexOf("@");
    if (at >= 0) input.value = before.slice(0, at) + input.value.slice(position);
    if (!selectedFiles.includes(file.path)) selectedFiles.push(file.path);
    renderFileChips();
    closeFileMenu();
    autoSize();
    input.focus();
  }

  function updateFileMenu() {
    var input = byId("input");
    var before = input.value.slice(0, input.selectionStart);
    var match = before.match(/(?:^|\s)@([^\s@]*)$/);
    if (!match) { closeFileMenu(); return; }
    closeCommandMenu();
    var query = match[1];
    fileMenuOpen = true;
    fileMenuIndex = 0;
    clearTimeout(fileQueryTimer);
    fileQueryTimer = setTimeout(function () {
      fetch("/api/files?token=" + encodeURIComponent(token) + "&q=" + encodeURIComponent(query))
        .then(function (response) { return response.json(); })
        .then(function (data) {
          fileResults = (data.files || []).slice(0, 12);
          fileMenuIndex = 0;
          renderFileMenu();
        })
        .catch(function () { fileResults = []; renderFileMenu(); });
    }, 120);
  }

  async function postGit(action) {
    var response = await fetch("/api/git?token=" + encodeURIComponent(token), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(action),
    });
    var data = await response.json();
    if (!response.ok) throw new Error(data.error || ("HTTP " + response.status));
    return data;
  }

  function changeStaged(change) {
    return change.status[0] !== " " && change.status[0] !== "?";
  }

  function renderGitModal() {
    var side = byId("git-side");
    var main = byId("git-main");
    clear(side);
    clear(main);
    var repo = gitState.repo;
    if (!repo || !repo.available) {
      side.appendChild(el("div", "git-empty", repo && repo.reason ? repo.reason : "当前目录不是 Git 仓库"));
      return;
    }
    var head = el("div"); head.style.display = "flex"; head.style.gap = "6px"; head.style.flexWrap = "wrap"; head.style.marginBottom = "8px";
    head.appendChild(el("span", "chip", repo.branch || "—"));
    head.appendChild(el("span", "chip", repo.changes.length + " 处改动"));
    side.appendChild(head);
    side.appendChild(el("h3", "", "改动"));
    if (!repo.changes.length) side.appendChild(el("div", "git-empty", "工作区干净"));
    repo.changes.forEach(function (change) {
      var row = el("div", "git-change");
      row.appendChild(el("span", "git-status", change.status));
      var path = el("span", "git-path" + (change.path === gitState.path ? " active" : ""), change.path);
      path.title = change.path;
      path.addEventListener("click", function () { loadGitDiff(change.path, changeStaged(change)); });
      row.appendChild(path);
      var button = el("button", "mini-btn", changeStaged(change) ? "−" : "+");
      button.type = "button";
      button.title = changeStaged(change) ? "取消暂存" : "暂存";
      button.addEventListener("click", function (event) {
        event.stopPropagation();
        runGitAction({ action: changeStaged(change) ? "unstage" : "stage", path: change.path });
      });
      row.appendChild(button);
      side.appendChild(row);
    });

    main.appendChild(el("h3", "", gitState.path ? (gitState.staged ? "已暂存 diff · " : "未暂存 diff · ") + gitState.path : "diff"));
    if (gitState.loading) main.appendChild(el("div", "git-empty", "正在读取 diff…"));
    else if (gitState.diff) main.appendChild(el("pre", "git-diff", gitState.diff));
    else main.appendChild(el("div", "git-empty", "点击左侧文件查看 diff"));
    var stagedCount = repo.changes.filter(changeStaged).length;
    byId("git-commit").disabled = stagedCount === 0;
    byId("commit-message").value = gitState.message;
  }

  async function loadGitDiff(path, staged) {
    gitState.path = path;
    gitState.staged = staged;
    gitState.loading = true;
    gitState.diff = "";
    renderGitModal();
    try {
      var response = await fetch("/api/git?token=" + encodeURIComponent(token) + "&path=" + encodeURIComponent(path) + "&staged=" + (staged ? "1" : "0"));
      var data = await response.json();
      if (!response.ok) throw new Error(data.error || ("HTTP " + response.status));
      gitState.diff = data.error ? "diff 读取失败：" + data.error : data.diff;
    } catch (error) {
      gitState.diff = "diff 读取失败：" + error.message;
    } finally {
      gitState.loading = false;
      renderGitModal();
    }
  }

  async function runGitAction(action) {
    try {
      await postGit(action);
      await load();
      gitState.repo = chat ? chat.state.repo : null;
      if (gitState.path) {
        var change = gitState.repo && gitState.repo.changes.find(function (item) { return item.path === gitState.path; });
        if (!change) { gitState.path = ""; gitState.diff = ""; }
      }
      renderGitModal();
      toast(action.action === "stage" ? "已暂存" : action.action === "unstage" ? "已取消暂存" : "已提交");
    } catch (error) {
      toast(error.message);
    }
  }

  function openGitModal() {
    if (!chat || !chat.state || !chat.state.repo || !chat.state.repo.available) {
      toast("当前目录不是 Git 仓库");
      return;
    }
    gitState.repo = chat.state.repo;
    gitState.message = "";
    byId("git-modal").classList.add("show");
    renderGitModal();
    var first = gitState.repo.changes[0];
    if (first) loadGitDiff(first.path, changeStaged(first));
  }

  function closeGitModal() {
    byId("git-modal").classList.remove("show");
  }

  function reviewStaged() {
    if (!gitState.repo) return;
    var staged = gitState.repo.changes.filter(changeStaged);
    if (!staged.length) { toast("先暂存要审查的文件"); return; }
    closeGitModal();
    sendText("请审查当前仓库的暂存区改动，指出风险、遗漏的测试和提交前需要修复的问题。先给结论，不要直接修改文件。");
  }

  function closeOverlays() {
    byId("sidebar").classList.remove("open");
    byId("inspector").classList.remove("open");
    byId("backdrop").classList.remove("show");
  }

  function closeInspector() {
    byId("inspector").classList.remove("open");
    byId("backdrop").classList.remove("show");
  }

  function toggleInspector() {
    var open = byId("inspector").classList.toggle("open");
    byId("backdrop").classList.toggle("show", open);
  }

  byId("menu").addEventListener("click", function () {
    byId("sidebar").classList.add("open");
    byId("backdrop").classList.add("show");
  });
  byId("palette-open").addEventListener("click", openPalette);
  byId("side-git").addEventListener("click", openGitModal);
  byId("workspace-new").addEventListener("click", function () { if (chat && !chat.busy) byId("new-chat").click(); });
  byId("workspace-search").addEventListener("click", function () { byId("search").focus(); });
  byId("palette").addEventListener("click", function (event) {
    if (event.target === byId("palette")) closePalette();
  });
  byId("palette-input").addEventListener("input", function () {
    paletteIndex = 0;
    renderPalette();
  });
  byId("palette-input").addEventListener("keydown", function (event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      paletteIndex = Math.min(paletteItems.length - 1, paletteIndex + 1);
      renderPalette();
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      paletteIndex = Math.max(0, paletteIndex - 1);
      renderPalette();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      var selected = paletteItems[paletteIndex];
      if (selected) { closePalette(); selected.run(); }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      closePalette();
    }
  });
  window.addEventListener("keydown", function (event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (paletteOpen) closePalette(); else openPalette();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "n") {
      event.preventDefault();
      if (chat && !chat.busy) byId("new-chat").click();
      return;
    }
    if (event.key === "Escape") {
      closePalette();
      closeFileMenu();
      closeGitModal();
    }
  });
  byId("inspector-toggle").addEventListener("click", toggleInspector);
  byId("inspector-close").addEventListener("click", closeInspector);
  byId("backdrop").addEventListener("click", closeOverlays);
  byId("new-chat").addEventListener("click", function () { if (chat && !chat.busy) post({ action: "new" }); closeOverlays(); });
  byId("rename").addEventListener("click", function () {
    if (!chat) return;
    var name = window.prompt("会话名称", chat.current.name || "");
    if (name && name.trim()) post({ action: "rename", name: name.trim() });
  });
  byId("stop").addEventListener("click", function () { post({ action: "abort" }); });
  byId("send").addEventListener("click", function () { sendText(byId("input").value); });
  byId("attach").addEventListener("click", function () { byId("image-input").click(); });
  byId("image-input").addEventListener("change", function () {
    addImageFiles(this.files);
    this.value = "";
  });
  byId("input").addEventListener("paste", function (event) {
    var items = event.clipboardData && event.clipboardData.items;
    if (!items) return;
    var files = [];
    for (var index = 0; index < items.length; index += 1) {
      if (items[index].type.indexOf("image/") === 0) {
        var file = items[index].getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length) { event.preventDefault(); addImageFiles(files); }
  });
  byId("input").addEventListener("input", function () {
    autoSize();
    updateFileMenu();
    updateCommandMenu();
  });
  byId("input").addEventListener("keydown", function (event) {
    if (commandMenuOpen) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        commandIndex = Math.min(commandResults.length - 1, commandIndex + 1);
        renderCommandMenu();
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        commandIndex = Math.max(0, commandIndex - 1);
        renderCommandMenu();
        return;
      }
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        if (commandResults[commandIndex]) chooseCommand(commandResults[commandIndex]);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        closeCommandMenu();
        return;
      }
    }
    if (fileMenuOpen) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        fileMenuIndex = Math.min(fileResults.length - 1, fileMenuIndex + 1);
        renderFileMenu();
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        fileMenuIndex = Math.max(0, fileMenuIndex - 1);
        renderFileMenu();
        return;
      }
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        if (fileResults[fileMenuIndex]) chooseFile(fileResults[fileMenuIndex]);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        closeFileMenu();
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendText(byId("input").value);
    }
  });
  byId("model-select").addEventListener("change", function () {
    var parts = this.value.split("|");
    if (parts.length !== 2) return;
    post({ action: "set_model", provider: parts[0], id: parts[1] }).then(function () { toast("已切换模型"); });
  });
  byId("thinking-select").addEventListener("change", function () {
    post({ action: "set_thinking", level: this.value }).then(function () { toast("已更新思考强度"); });
  });
  byId("git-close").addEventListener("click", closeGitModal);
  byId("git-review").addEventListener("click", reviewStaged);
  byId("commit-message").addEventListener("input", function () { gitState.message = this.value; });
  byId("git-commit").addEventListener("click", async function () {
    var message = byId("commit-message").value.trim();
    if (!message) { toast("请填写提交信息"); return; }
    if (!window.confirm("提交当前暂存区的改动？\n\n" + message)) return;
    try {
      await postGit({ action: "commit", message: message });
      closeGitModal();
      await load();
      toast("已提交");
    } catch (error) {
      toast(error.message);
    }
  });
  byId("git-modal").addEventListener("click", function (event) {
    if (event.target === byId("git-modal")) closeGitModal();
  });
  window.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      closeFileMenu();
      closeGitModal();
    }
  });
  byId("search").addEventListener("input", function (event) {
    filter = event.target.value.trim();
    conversationKey = "";
    renderConversations();
  });
  byId("tabs").addEventListener("click", function (event) {
    var button = event.target.closest("[data-tab]");
    if (!button) return;
    activeTab = button.dataset.tab;
    Array.prototype.forEach.call(byId("tabs").children, function (tab) {
      tab.classList.toggle("active", tab === button);
    });
    inspectorKey = "";
    if (chat) renderInspector();
  });
  byId("chat-tabs").addEventListener("click", function (event) {
    var button = event.target.closest("[data-view]");
    if (!button) return;
    if (button.dataset.view === "chat") { setView("chat"); return; }
    setView("trajectory");
  });

  var themeButton = byId("theme");
  function paintTheme(mode) {
    themeButton.innerHTML = mode === "dark"
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>';
    themeButton.title = mode === "dark" ? "切换到浅色" : "切换到深色";
  }
  function setTheme(mode) {
    document.documentElement.dataset.theme = mode;
    try { localStorage.setItem("pi-workbench-theme", mode); } catch (error) {}
    paintTheme(mode);
  }
  var savedTheme = null;
  try { savedTheme = localStorage.getItem("pi-workbench-theme"); } catch (error) {}
  var forcedTheme = new URLSearchParams(window.location.search).get("theme");
  setTheme(forcedTheme === "dark" || forcedTheme === "light" ? forcedTheme : savedTheme === "dark" || savedTheme === "light" ? savedTheme : (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  themeButton.addEventListener("click", function () {
    setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  });

  renderFileChips();
  load();
  setInterval(function () { if (!document.hidden) load(); }, 500);
  byId("input").focus();
})();
</script>
</body>
</html>`;
