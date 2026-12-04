import { createCrystalizedBall } from './crystalized-ball.js';
import { createPatternWaves } from './pattern-waves.js';

(() => {
  const $ = (id) => document.getElementById(id);

  let backendPort = localStorage.getItem("elytra_backend_port") || "8765";
  const getHttpBase = () => `http://127.0.0.1:${backendPort}`;
  const getWsUrl = () => `ws://127.0.0.1:${backendPort}/ws`;

  let ws = null;
  let reconnectTimer = null;
  let audioLevel = 0;
  let currentState = "LISTENING";
  let accentColor = "#ffffff";
  let crystalBall = null;
  let allLogs = [];
  let activeChatId = "";
  let contentMap = new Map();

  // ── WebSocket Connection to Local PC Backend ──────────────────────────
  function connectWS() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (ws) {
      try { ws.close(); } catch {}
    }

    $("backend-url-label").textContent = getHttpBase();
    $("backend-port-input").value = backendPort;
    $("conn-label").textContent = "CONNECTING";

    ws = new WebSocket(getWsUrl());

    ws.onopen = () => {
      $("conn-dot").classList.add("online");
      $("conn-label").textContent = "CONNECTED";
      $("offline-banner").hidden = true;
      ws.send(JSON.stringify({ type: "request_snapshot" }));
    };

    ws.onclose = () => {
      $("conn-dot").classList.remove("online");
      $("conn-label").textContent = "OFFLINE";
      $("offline-banner").hidden = false;
      $("orb-state-text").textContent = "WAITING FOR BACKEND";
      reconnectTimer = setTimeout(connectWS, 2000);
    };

    ws.onerror = () => {
      try { ws.close(); } catch {}
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        handleEvent(msg);
      } catch (e) {
        console.error("WS parse error", e);
      }
    };
  }

  function sendWS(type, data = {}) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type, data }));
    }
  }

  // ── Event Router ──────────────────────────────────────────────────────
  function handleEvent(msg) {
    switch (msg.type) {
      case "snapshot":
        applySnapshot(msg.data);
        break;
      case "state":
        setState(msg.state);
        break;
      case "audio_level":
        audioLevel = msg.level || 0;
        syncCrystalBall();
        break;
      case "muted":
        setMutedUI(!!msg.muted);
        break;
      case "plan_mode":
        $("btn-plan").classList.toggle("active", !!msg.enabled);
        break;
      case "log":
        appendLog(msg.text);
        break;
      case "chat_log":
        if (!msg.chat_id || msg.chat_id === activeChatId) {
          appendChatMessage(msg.text);
        }
        if (msg.chats) renderChats(msg.chats);
        break;
      case "chat_switched":
        activeChatId = msg.active_chat_id || "";
        renderChats(msg.chats || []);
        renderMessages(msg.messages || []);
        break;
      case "chats_updated":
        renderChats(msg.chats || []);
        break;
      case "file_selected":
        if (msg.name) {
          $("file-pill-name").textContent = msg.name;
          $("file-pill").hidden = false;
        } else {
          $("file-pill").hidden = true;
        }
        break;
      case "tasks":
        renderTasks(msg.tasks || []);
        break;
      case "content":
        showContentCard(msg.key, msg.title, msg.text);
        openViewer();
        break;
      case "camera_frame":
      case "image":
        $("viewer-media").hidden = false;
        $("viewer-video").hidden = true;
        $("viewer-img").hidden = false;
        $("viewer-img").src = msg.data;
        $("btn-viewer-open").hidden = false;
        if (msg.type === "image") openViewer();
        break;
      case "video_open":
        $("viewer-media").hidden = false;
        $("viewer-img").hidden = true;
        $("viewer-video").hidden = false;
        $("viewer-video").src = msg.source;
        $("viewer-video").muted = !!msg.muted;
        $("btn-viewer-open").hidden = false;
        openViewer();
        break;
      case "video_close":
        $("viewer-video").pause();
        $("viewer-video").hidden = true;
        if ($("viewer-img").hidden) $("viewer-media").hidden = true;
        break;
      case "video_mute":
        $("viewer-video").muted = !!msg.muted;
        break;
      case "review":
        showReviewCard(msg);
        openViewer();
        break;
      case "quiz_show":
        showQuizCard(msg);
        openViewer();
        break;
      case "quiz_hide":
        contentMap.delete("__quiz__");
        renderContentCards();
        break;
      case "confirm_show":
        $("confirm-title").textContent = msg.title || "Confirm Action";
        $("confirm-detail").textContent = msg.detail || "";
        $("confirm-modal").hidden = false;
        break;
      case "confirm_hide":
        $("confirm-modal").hidden = true;
        break;
      case "phone_connected":
        $("phone-badge").hidden = false;
        break;
      case "config":
        applyConfig(msg.data);
        break;
      case "reconfig":
        applyConfig(msg.config);
        openSettings(true);
        break;
      case "shutdown":
        $("conn-dot").classList.remove("online");
        $("conn-label").textContent = "STOPPED";
        $("offline-banner").hidden = false;
        break;
    }
  }

  function applySnapshot(s) {
    if (!s) return;
    setState(s.state || "LISTENING");
    setMutedUI(!!s.muted);
    $("btn-plan").classList.toggle("active", !!s.plan_mode);
    activeChatId = s.active_chat_id || "";
    renderChats(s.chats || []);
    renderMessages(s.messages || []);
    allLogs = Array.isArray(s.logs) ? s.logs : [];
    renderLogs();
    renderTasks(s.tasks || []);
    renderPlugins(s.plugins || []);
    if (s.config) {
      applyConfig(s.config);
      if (!s.config.ready) openSettings(true);
    }
    if (s.current_file) {
      $("file-pill-name").textContent = s.current_file;
      $("file-pill").hidden = false;
    }
    if (Array.isArray(s.content) && s.content.length) {
      s.content.forEach((c) => contentMap.set(c.key, c));
      renderContentCards();
      $("btn-viewer-open").hidden = false;
    }
    if (s.confirm) {
      $("confirm-title").textContent = s.confirm.title || "";
      $("confirm-detail").textContent = s.confirm.detail || "";
      $("confirm-modal").hidden = false;
    }
  }

  function applyConfig(cfg) {
    if (!cfg) return;
    if (cfg.assistant_name) {
      $("assistant-name").textContent = cfg.assistant_name.toUpperCase();
      $("cfg-name").value = cfg.assistant_name;
    }
    if (cfg.voice) $("cfg-voice").value = cfg.voice;
    if (cfg.os_system) $("cfg-os").value = cfg.os_system;
    if (cfg.ui_color) {
      accentColor = cfg.ui_color;
      $("cfg-color").value = cfg.ui_color;
      syncCrystalBall();
    }
  }

  function setState(st) {
    currentState = String(st || "LISTENING").toUpperCase();
    $("state-label").textContent = currentState;
    $("state-pill").setAttribute("data-state", currentState);
    $("orb-state-text").textContent = currentState;
    syncCrystalBall();
  }

  function setMutedUI(muted) {
    const btn = $("btn-mute");
    btn.textContent = muted ? "Muted" : "Mic On";
    btn.classList.toggle("muted", muted);
  }

  // ── Dock Navigation ───────────────────────────────────────────────────
  function switchView(name) {
    document.querySelectorAll("#bottom-dock .dock-item").forEach((b) => {
      b.classList.toggle("active", b.dataset.view === name);
    });
    document.querySelectorAll(".stage .view").forEach((v) => {
      v.classList.toggle("active", v.id === `view-${name}`);
    });
  }

  function openViewer() {
    $("btn-viewer-open").hidden = false;
    $("viewer-modal").hidden = false;
  }

  // ── Chats & Messages ──────────────────────────────────────────────────
  function renderChats(chats) {
    const el = $("chat-list");
    el.innerHTML = "";
    chats.forEach((c) => {
      const row = document.createElement("div");
      row.className = "chat-item" + (c.id === activeChatId ? " active" : "");
      const title = document.createElement("span");
      title.className = "chat-item-title";
      title.textContent = c.title || "New Chat";
      row.onclick = () => sendWS("chat_switch", { chat_id: c.id });

      const del = document.createElement("button");
      del.className = "chat-item-del";
      del.textContent = "×";
      del.title = "Delete chat";
      del.onclick = (e) => {
        e.stopPropagation();
        sendWS("chat_delete", { chat_id: c.id });
      };

      row.append(title, del);
      el.appendChild(row);
    });
  }

  function renderMessages(messages) {
    const feed = $("chat-feed");
    feed.innerHTML = "";
    messages.forEach((m) => appendChatMessage(m));
  }

  function appendChatMessage(raw) {
    const text = String(raw || "").trim();
    if (!text) return;
    const feed = $("chat-feed");
    const div = document.createElement("div");

    if (text.startsWith("YOU:")) {
      div.className = "msg msg-u";
      div.innerHTML = `<div class="msg-lbl">You</div>`;
      div.append(document.createTextNode(text.slice(4).trim()));
    } else if (text.startsWith("SYS:")) {
      div.className = "msg msg-sys";
      div.textContent = text.slice(4).trim();
    } else {
      const idx = text.indexOf(":");
      const body = idx > 0 && idx < 20 ? text.slice(idx + 1).trim() : text;
      const speaker = idx > 0 && idx < 20 ? text.slice(0, idx).trim() : "Assistant";
      div.className = "msg msg-j";
      const lbl = document.createElement("div");
      lbl.className = "msg-lbl";
      lbl.textContent = speaker;
      div.append(lbl, document.createTextNode(body));
    }

    feed.appendChild(div);
    feed.scrollTop = feed.scrollHeight;
  }

  // ── Viewer / Content / Review / Quiz ──────────────────────────────────
  function showContentCard(key, title, text) {
    contentMap.set(key || title, { key: key || title, title, text });
    renderContentCards();
  }

  function showReviewCard(msg) {
    const lines = [msg.summary || ""];
    (msg.findings || []).forEach((f) => {
      lines.push(`\n[${(f.severity || "note").toUpperCase()}] ${f.heading || ""}\n${f.detail || ""}`);
      if (f.suggestion) lines.push(`Suggestion: ${f.suggestion}`);
    });
    showContentCard("__review__", msg.title || "Review", lines.join("\n"));
  }

  function showQuizCard(msg) {
    const container = $("viewer-content");
    container.innerHTML = "";
    const card = document.createElement("div");
    card.className = "content-card";
    const h = document.createElement("h4");
    h.textContent = `Quiz: ${msg.topic || "Practice"}`;
    card.appendChild(h);

    const answers = {};
    (msg.questions || []).forEach((q, idx) => {
      const wrap = document.createElement("div");
      wrap.style.margin = "10px 0";
      const p = document.createElement("div");
      p.textContent = `${idx + 1}. ${q.question || q.prompt || ""}`;
      wrap.appendChild(p);
      const inp = document.createElement("input");
      inp.style.width = "100%";
      inp.style.marginTop = "4px";
      inp.style.padding = "7px 10px";
      inp.style.background = "rgba(255,255,255,0.05)";
      inp.style.border = "1px solid rgba(255,255,255,0.12)";
      inp.style.borderRadius = "8px";
      inp.style.color = "#fff";
      inp.oninput = () => { answers[String(idx)] = inp.value; };
      wrap.appendChild(inp);
      card.appendChild(wrap);
    });

    const btn = document.createElement("button");
    btn.className = "btn-primary btn-sm";
    btn.textContent = "Submit Quiz";
    btn.onclick = () => sendWS("quiz_submit", { answers });
    card.appendChild(btn);
    container.appendChild(card);
  }

  function renderContentCards() {
    const container = $("viewer-content");
    if (contentMap.size === 0) {
      container.innerHTML = `<div class="empty-state">No active content.</div>`;
      return;
    }
    container.innerHTML = "";
    Array.from(contentMap.values()).reverse().forEach((c) => {
      const card = document.createElement("div");
      card.className = "content-card";
      const h = document.createElement("h4");
      h.textContent = c.title || "Content";
      const pre = document.createElement("pre");
      pre.textContent = c.text || "";
      card.append(h, pre);
      container.appendChild(card);
    });
  }

  // ── Tasks ─────────────────────────────────────────────────────────────
  function renderTasks(tasks) {
    const list = $("task-list");
    list.innerHTML = "";
    if (!tasks.length) {
      list.innerHTML = `<div class="empty-state">No background tasks yet.</div>`;
      return;
    }
    tasks.forEach((t) => {
      const card = document.createElement("div");
      card.className = "task-card";
      const status = String(t.status || "pending").toLowerCase();

      const top = document.createElement("div");
      top.className = "task-top";
      const title = document.createElement("span");
      title.className = "task-title";
      title.textContent = t.title || t.task || t.id;
      const badge = document.createElement("span");
      badge.className = `badge ${status}`;
      badge.textContent = status;
      top.append(title, badge);

      const actions = document.createElement("div");
      actions.className = "task-actions";

      if (status === "running" || status === "queued" || status === "pending") {
        actions.appendChild(mkTaskBtn("Cancel", () => sendWS("task_command", { action: "cancel", payload: { task_id: t.id } })));
        actions.appendChild(mkTaskBtn("Finish", () => sendWS("task_command", { action: "finish", payload: { task_id: t.id } })));
      } else {
        actions.appendChild(mkTaskBtn("Retry", () => sendWS("task_command", { action: "retry", payload: { task_id: t.id } })));
        actions.appendChild(mkTaskBtn("Delete", () => sendWS("task_command", { action: "delete", payload: { task_id: t.id } })));
      }
      if (t.report || t.result || t.error) {
        actions.appendChild(mkTaskBtn("View Report", () => {
          showContentCard(`task:${t.id}`, t.title || "Task Report", t.report || t.result || t.error);
          openViewer();
        }));
      }

      card.append(top, actions);
      list.appendChild(card);
    });
  }

  function mkTaskBtn(label, fn) {
    const b = document.createElement("button");
    b.className = "btn-pill";
    b.textContent = label;
    b.onclick = fn;
    return b;
  }

  // ── Logs & Plugins ────────────────────────────────────────────────────
  function appendLog(line) {
    allLogs.push(String(line || ""));
    if (allLogs.length > 400) allLogs.shift();
    renderLogs();
  }

  function renderLogs() {
    const q = ($("log-filter").value || "").toLowerCase();
    const box = $("log-box");
    const filtered = q ? allLogs.filter((l) => l.toLowerCase().includes(q)) : allLogs;
    box.textContent = filtered.join("\n");
    box.scrollTop = box.scrollHeight;
  }

  function renderPlugins(plugins) {
    const list = $("plugin-list");
    list.innerHTML = "";
    if (!plugins.length) {
      list.innerHTML = `<div class="empty-state">No plugins reported.</div>`;
      return;
    }
    plugins.forEach((p) => {
      const card = document.createElement("div");
      card.className = "plugin-card";
      card.innerHTML = `
        <div class="task-top">
          <span class="task-title">${escapeHtml(p.name || p.id || "Plugin")}</span>
          <span class="badge ${p.enabled ? "completed" : ""}">${p.enabled ? "Enabled" : "Disabled"}</span>
        </div>
        <div style="font-size:12px;color:var(--muted);line-height:1.45">${escapeHtml(p.description || "")}</div>
      `;
      list.appendChild(card);
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function openSettings(isReconfig = false) {
    $("settings-modal-title").textContent = isReconfig ? "API Key & Initial Setup" : "Settings";
    $("settings-modal").hidden = false;
  }

  // ── CrystalizedBall & PatternWaves ────────────────────────────────────
  function initPatternWavesBg() {
    const bg = $("pattern-waves-bg");
    if (!bg) return;
    createPatternWaves(bg, {
      preset: "silk",
      color: "#ffffff",
      backgroundColor: "#000000",
      fade: "edges",
      opacity: 0.35,
      interactive: false,
    });
  }

  function initCrystalizedBall() {
    const container = $("crystalized-ball-root");
    if (!container) return;
    crystalBall = createCrystalizedBall(container, {
      preset: "eclipse",
      color: accentColor,
      size: 0.82,
      crackle: 0.65,
      fill: 0.5,
      particleCount: 14000,
      interactive: true,
      hoverStrength: 0.7,
    });
    syncCrystalBall();
  }

  function syncCrystalBall() {
    if (!crystalBall) return;
    const lvl = Math.max(0, Math.min(1, Number(audioLevel) || 0));
    if (currentState === "SPEAKING") {
      crystalBall.update({
        color: "#22c55e",
        motion: "rise",
        crackle: 0.65 + lvl * 0.65,
        flares: 0.55 + lvl * 0.5,
        glow: 0.9 + lvl * 0.6,
        sparks: 0.5 + lvl * 0.5,
        speed: 1.1 + lvl * 1.1,
        dustSpeed: 1.2 + lvl * 1.0,
      });
    } else if (currentState === "THINKING") {
      crystalBall.update({
        color: "#f59e0b",
        motion: "orbit",
        crackle: 0.85,
        flares: 0.75,
        glow: 1.0,
        sparks: 0.7,
        speed: 1.4,
        dustSpeed: 1.5,
      });
    } else if (currentState === "SLEEPING") {
      crystalBall.update({
        color: "#52525b",
        motion: "fall",
        crackle: 0.25,
        flares: 0.25,
        glow: 0.45,
        sparks: 0.15,
        speed: 0.5,
        dustSpeed: 0.5,
      });
    } else {
      crystalBall.update({
        color: accentColor || "#ffffff",
        motion: "rise",
        crackle: 0.55 + lvl * 0.55,
        flares: 0.45 + lvl * 0.35,
        glow: 0.8 + lvl * 0.4,
        sparks: 0.4 + lvl * 0.35,
        speed: 0.9 + lvl * 0.6,
        dustSpeed: 0.9 + lvl * 0.5,
      });
    }
  }

  // ── UI Event Bindings ─────────────────────────────────────────────────
  function bindEvents() {
    document.querySelectorAll("#bottom-dock .dock-item").forEach((btn) => {
      btn.onclick = () => switchView(btn.dataset.view);
    });

    $("btn-viewer-open").onclick = () => openViewer();
    $("btn-close-viewer").onclick = () => { $("viewer-modal").hidden = true; };

    $("btn-reconnect").onclick = () => {
      const p = ($("backend-port-input").value || "").trim();
      if (/^\d+$/.test(p)) {
        backendPort = p;
        localStorage.setItem("elytra_backend_port", p);
      }
      connectWS();
    };

    $("btn-send").onclick = sendCommand;
    $("cmd-input").onkeydown = (e) => {
      if (e.key === "Enter") sendCommand();
    };

    function sendCommand() {
      const inp = $("cmd-input");
      const text = inp.value.trim();
      if (!text) return;
      inp.value = "";
      sendWS("text_command", { text });
    }

    $("btn-mute").onclick = () => sendWS("toggle_mute");
    $("btn-wake").onclick = () => sendWS("wake_manual");
    $("btn-interrupt").onclick = () => sendWS("interrupt");
    $("btn-plan").onclick = () => {
      const next = !$("btn-plan").classList.contains("active");
      sendWS("plan_mode", { enabled: next });
    };
    $("btn-remote").onclick = () => sendWS("remote_clicked");

    const ptt = $("btn-ptt");
    ptt.onmousedown = () => sendWS("push_to_talk", { active: true });
    ptt.onmouseup = () => sendWS("push_to_talk", { active: false });
    ptt.onmouseleave = () => sendWS("push_to_talk", { active: false });

    $("btn-new-chat").onclick = () => sendWS("chat_create", { title: "" });
    $("btn-clear-file").onclick = () => sendWS("clear_file");

    $("file-input").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const fd = new FormData();
      fd.append("file", file);
      await fetch(`${getHttpBase()}/api/upload`, { method: "POST", body: fd });
      e.target.value = "";
    };

    $("btn-create-task").onclick = () => {
      const inp = $("new-task-input");
      const task = inp.value.trim();
      if (!task) return;
      inp.value = "";
      sendWS("task_command", { action: "start", payload: { task, origin: "desk", deliver: "panel" } });
    };
    $("btn-clear-tasks").onclick = () => sendWS("task_command", { action: "delete_history", payload: {} });

    $("log-filter").oninput = renderLogs;
    $("btn-clear-logs").onclick = () => {
      allLogs = [];
      renderLogs();
    };

    $("btn-confirm-accept").onclick = () => sendWS("confirm_response", { accepted: true });
    $("btn-confirm-cancel").onclick = () => sendWS("confirm_response", { accepted: false });

    $("btn-settings").onclick = () => openSettings(false);
    $("btn-close-settings").onclick = () => { $("settings-modal").hidden = true; };
    $("btn-save-settings").onclick = () => {
      const payload = {
        assistant_name: $("cfg-name").value.trim(),
        voice: $("cfg-voice").value,
        os_system: $("cfg-os").value,
        ui_color: $("cfg-color").value,
      };
      const key = $("cfg-api-key").value.trim();
      if (key) payload.gemini_api_key = key;
      sendWS("setup_save", payload);
      sendWS("voice_change", { voice: payload.voice });
      $("cfg-api-key").value = "";
      $("settings-modal").hidden = true;
    };
  }

  bindEvents();
  initPatternWavesBg();
  initCrystalizedBall();
  connectWS();
})();
