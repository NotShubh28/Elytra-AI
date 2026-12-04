const ARROW_UP = [12, 4.5, 18.5, 11, 14.25, 11, 14.25, 19.5, 9.75, 19.5, 9.75, 11, 5.5, 11];
const SQUARE = [12, 6, 18, 6, 18, 12, 18, 18, 6, 18, 6, 12, 6, 6];
const LINE = 22;
const EDGE = 11;

const ICONS = {
  plus: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  spark: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>`,
  attach: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>`,
  globe: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
  file: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
  close: `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  help: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`
};

const DEFAULT_SOURCES = [
  { key: 'files', name: 'Photos & files', description: 'Upload from this device', icon: ICONS.attach, attach: true },
  { key: 'web', name: 'Web search', description: 'Live results', icon: ICONS.globe }
];

const DEFAULT_COMMANDS = [
  { key: 'summarize', name: '/summarize', description: 'Digest the thread so far' },
  { key: 'explain', name: '/explain', description: 'A plain-language walkthrough' },
  { key: 'tasks', name: '/tasks', description: 'Turn this into a to-do list' }
];

const DEFAULT_EFFORTS = ['Low', 'Medium', 'High', 'Extra', 'Max'];

const mix = (a, b, t) => a + (b - a) * t;
const pathAt = (a, b, t) => {
  let d = '';
  for (let i = 0; i < a.length; i += 2) {
    d += `${i ? 'L' : 'M'}${mix(a[i], b[i], t).toFixed(2)} ${mix(a[i + 1], b[i + 1], t).toFixed(2)}`;
  }
  return `${d}Z`;
};

const parseToken = (draft) => {
  const m = /(^|\s)([@/])([\w-]*)$/.exec(draft);
  if (!m) return null;
  return { kind: m[2] === '@' ? 'at' : 'slash', query: m[3].toLowerCase(), start: m.index + m[1].length };
};

export function createPromptBar(container, initialOptions = {}) {
  let opts = {
    placeholder: 'Ask anything',
    sources: DEFAULT_SOURCES,
    commands: DEFAULT_COMMANDS,
    efforts: DEFAULT_EFFORTS,
    defaultEffort: 'Medium',
    busy: false,
    onSend: null,
    onStop: null,
    onAttach: null,
    onClearAttachment: null,
    onEffortChange: null,
    background: '#0d0d10',
    color: '#f5f5f5',
    menuBackground: '#141418',
    sparkColor: '#b39dff',
    sparkBoost: 1,
    width: 640,
    radius: 18,
    maxRows: 5,
    morphDuration: 240,
    squash: 0.12,
    tilt: 8,
    pressScale: 0.96,
    ...initialOptions
  };

  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  let draft = '';
  let attachments = [];
  let plusOpen = false;
  let effortOpen = false;
  let dismissed = false;
  let active = 0;
  let effortIndex = Math.max(0, opts.efforts.indexOf(opts.defaultEffort));
  if (effortIndex < 0) effortIndex = Math.max(0, Math.floor((opts.efforts.length - 1) / 2));

  // Build DOM
  const root = document.createElement('div');
  root.className = 'prompt-bar';
  container.appendChild(root);

  const menuEl = document.createElement('div');
  menuEl.className = 'prompt-bar__menu';
  menuEl.hidden = true;
  root.appendChild(menuEl);

  const fieldEl = document.createElement('div');
  fieldEl.className = 'prompt-bar__field';
  fieldEl.setAttribute('role', 'presentation');
  root.appendChild(fieldEl);

  const sparkCanvas = document.createElement('canvas');
  sparkCanvas.className = 'prompt-bar__sparks';
  sparkCanvas.setAttribute('aria-hidden', 'true');
  fieldEl.appendChild(sparkCanvas);

  const chipsEl = document.createElement('div');
  chipsEl.className = 'prompt-bar__chips';
  chipsEl.hidden = true;
  fieldEl.appendChild(chipsEl);

  const textarea = document.createElement('textarea');
  textarea.className = 'prompt-bar__input';
  textarea.rows = 1;
  textarea.placeholder = opts.placeholder;
  textarea.setAttribute('aria-label', 'Prompt');
  fieldEl.appendChild(textarea);

  const barEl = document.createElement('div');
  barEl.className = 'prompt-bar__bar';
  fieldEl.appendChild(barEl);

  const plusBtn = document.createElement('button');
  plusBtn.type = 'button';
  plusBtn.className = 'prompt-bar__tool';
  plusBtn.setAttribute('aria-label', 'Add files and sources');
  plusBtn.innerHTML = ICONS.plus;
  barEl.appendChild(plusBtn);

  const effortBtn = document.createElement('button');
  effortBtn.type = 'button';
  effortBtn.className = 'prompt-bar__pick';
  effortBtn.setAttribute('aria-label', 'Choose effort');
  barEl.appendChild(effortBtn);

  const spacer = document.createElement('span');
  spacer.className = 'prompt-bar__spacer';
  barEl.appendChild(spacer);

  const sendBtn = document.createElement('button');
  sendBtn.type = 'button';
  sendBtn.className = 'prompt-bar__send';
  sendBtn.innerHTML = `<svg class="prompt-bar__glyph" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="${pathAt(ARROW_UP, SQUARE, 0)}" /></svg>`;
  barEl.appendChild(sendBtn);

  const glyphSvg = sendBtn.querySelector('svg');
  const glyphPath = sendBtn.querySelector('path');

  // Morph animation state
  let morphT = opts.busy ? 1 : 0;
  let morphRaf = 0;

  const animateMorph = (target) => {
    cancelAnimationFrame(morphRaf);
    if (reduce) {
      morphT = target;
      glyphPath.setAttribute('d', pathAt(ARROW_UP, SQUARE, morphT));
      glyphSvg.style.transform = '';
      return;
    }
    const startT = morphT;
    const dir = target > startT ? 1 : -1;
    const t0 = performance.now();
    const dur = opts.morphDuration;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      morphT = startT + (target - startT) * eased;
      glyphPath.setAttribute('d', pathAt(ARROW_UP, SQUARE, morphT));
      const goo = Math.sin(morphT * Math.PI);
      const sx = 1 - opts.squash * goo;
      glyphSvg.style.transform = goo ? `rotate(${dir * opts.tilt * goo}deg) scale(${sx}, ${1 / sx})` : '';
      if (p < 1) morphRaf = requestAnimationFrame(step);
    };
    morphRaf = requestAnimationFrame(step);
  };

  // Sparks animation state (when effort === Max)
  let sparkRaf = 0;
  let typingEnergy = 0;
  let typingStrokes = 0;

  const stopSparks = () => {
    cancelAnimationFrame(sparkRaf);
    sparkRaf = 0;
    const ctx = sparkCanvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, sparkCanvas.width, sparkCanvas.height);
  };

  const startSparks = () => {
    if (sparkRaf || reduce) return;
    const ctx = sparkCanvas.getContext('2d');
    if (!ctx) return;
    let w = 0;
    let h = 0;
    let last = performance.now();
    let due = 0;
    let speed = 1;
    let pulse = 0;
    const parts = [];

    const resize = () => {
      const rect = sparkCanvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = rect.width;
      h = rect.height;
      sparkCanvas.width = Math.round(w * dpr);
      sparkCanvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const spawn = (burst) => {
      parts.push({
        x: Math.random() * w,
        y: burst ? h * (0.2 + Math.random() * 0.8) : h + 3,
        r: 0.9 + Math.random() * 1.1,
        vy: -(7 + Math.random() * 9),
        sway: (Math.random() - 0.5) * 10,
        phase: Math.random() * Math.PI * 2,
        life: burst ? Math.random() * 1.2 : 0,
        span: 2.4 + Math.random() * 2.4
      });
    };

    resize();
    for (let i = 0; i < 22; i += 1) spawn(true);

    const tick = (now) => {
      if (!isMaxed()) {
        stopSparks();
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      typingEnergy *= Math.exp(-dt / 0.8);
      pulse *= Math.exp(-dt / 0.16);
      if (typingStrokes > 0) {
        typingStrokes = 0;
        if (opts.sparkBoost > 0) pulse = 1;
      }
      const energy = typingEnergy * opts.sparkBoost;
      speed += (1 + energy * 6 - speed) * (1 - Math.exp(-dt / 0.15));
      due += dt;
      while (due > 0.14) {
        due -= 0.14;
        if (parts.length < 30) spawn(false);
      }
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = opts.sparkColor;
      ctx.shadowColor = opts.sparkColor;
      ctx.shadowBlur = 6 + energy * 10 + pulse * 6;
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        const p = parts[i];
        p.life += dt;
        if (p.life > p.span) {
          parts.splice(i, 1);
          continue;
        }
        const k = p.life / p.span;
        const twinkle = 0.7 + 0.3 * Math.sin((now / 160) * (1 + energy) + p.phase);
        p.y += p.vy * dt * speed;
        if (p.y < -4) {
          p.y = h + 3;
          p.x = Math.random() * w;
        }
        const edge = Math.min(1, Math.max(0, p.y / 14), Math.max(0, (h - p.y) / 14));
        ctx.globalAlpha = Math.min(1, Math.sin(k * Math.PI) * (0.9 + energy * 0.25) * twinkle) * edge;
        ctx.beginPath();
        ctx.arc(
          p.x + Math.sin((now / 900) * (1 + energy * 0.8) + p.phase) * p.sway,
          p.y,
          p.r * twinkle * (1 + energy * 0.35),
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      sparkRaf = requestAnimationFrame(tick);
    };
    sparkRaf = requestAnimationFrame(tick);
  };

  const isMaxed = () => opts.efforts.length > 1 && effortIndex === opts.efforts.length - 1;
  const getOpenKind = () => {
    if (plusOpen) return 'at';
    const tok = dismissed ? null : parseToken(draft);
    if (tok) return tok.kind;
    if (effortOpen) return 'effort';
    return null;
  };
  const getList = (kind) => {
    const tok = dismissed ? null : parseToken(draft);
    const q = plusOpen ? '' : (tok?.query ?? '');
    if (kind === 'at') return opts.sources.filter((s) => s.name.toLowerCase().includes(q));
    if (kind === 'slash') return opts.commands.filter((c) => c.name.replace(/^\//, '').toLowerCase().startsWith(q));
    return [];
  };

  const focusInput = () => textarea.focus({ preventScroll: true });
  const closeMenus = () => {
    plusOpen = false;
    effortOpen = false;
    renderMenu();
  };

  const applyVars = () => {
    root.style.setProperty('--pb-bg', opts.background);
    root.style.setProperty('--pb-ink', opts.color);
    root.style.setProperty('--pb-menu', opts.menuBackground);
    root.style.setProperty('--pb-w', `${opts.width}px`);
    root.style.setProperty('--pb-radius', `${opts.radius}px`);
    root.style.setProperty('--pb-spark', opts.sparkColor);
    root.style.setProperty('--pb-press', String(opts.pressScale));
  };

  const autoResize = () => {
    textarea.style.height = '0px';
    const max = LINE * opts.maxRows;
    textarea.style.height = `${Math.min(textarea.scrollHeight, max)}px`;
    textarea.style.overflowY = textarea.scrollHeight > max ? 'auto' : 'hidden';
  };

  const renderChips = () => {
    chipsEl.innerHTML = '';
    chipsEl.hidden = attachments.length === 0;
    attachments.forEach((file, i) => {
      const chip = document.createElement('span');
      chip.className = 'prompt-bar__chip';
      chip.innerHTML = `${ICONS.file}<span class="prompt-bar__chip-name"></span>`;
      chip.querySelector('.prompt-bar__chip-name').textContent = file;
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'prompt-bar__chip-x';
      x.setAttribute('aria-label', `Remove ${file}`);
      x.innerHTML = ICONS.close;
      x.onclick = (e) => {
        e.stopPropagation();
        attachments = attachments.filter((_, j) => j !== i);
        opts.onClearAttachment?.(file);
        render();
      };
      chip.appendChild(x);
      chipsEl.appendChild(chip);
    });
  };

  const stepAt = (i) => `calc(${EDGE}px + (100% - ${EDGE * 2}px) * ${i / Math.max(1, opts.efforts.length - 1)})`;
  const fillAt = (i) => (i === opts.efforts.length - 1 ? '100%' : `calc(${stepAt(i)} + 7px)`);

  const setEffort = (i) => {
    const next = Math.max(0, Math.min(opts.efforts.length - 1, i));
    if (next === effortIndex) return;
    effortIndex = next;
    opts.onEffortChange?.(opts.efforts[next]);
    render();
  };

  const pickRow = (row, kind) => {
    const tok = dismissed ? null : parseToken(draft);
    const head = tok ? draft.slice(0, tok.start) : draft;
    if (row.attach) {
      draft = head;
      textarea.value = draft;
      Promise.resolve(opts.onAttach?.()).then((files) => {
        if (!files) return;
        const arr = Array.isArray(files) ? files : [files];
        attachments = [...attachments, ...arr.filter(Boolean)];
        render();
      });
    } else if (kind === 'at') {
      draft = `${head}@${row.name} `;
      textarea.value = draft;
    } else {
      draft = `${head}${row.name} `;
      textarea.value = draft;
    }
    plusOpen = false;
    dismissed = false;
    render();
    focusInput();
  };

  const renderMenu = () => {
    const kind = getOpenKind();
    if (!kind) {
      menuEl.hidden = true;
      menuEl.innerHTML = '';
      return;
    }
    menuEl.hidden = false;
    menuEl.setAttribute('data-kind', kind);
    menuEl.innerHTML = '';

    if (kind === 'effort') {
      const level = opts.efforts[effortIndex] ?? '';
      menuEl.innerHTML = `
        <div class="prompt-bar__effort-head">
          <span class="prompt-bar__effort-title">Effort</span>
          <span class="prompt-bar__effort-level">${level}</span>
          <span class="prompt-bar__effort-help" title="Higher effort thinks longer">${ICONS.help}</span>
        </div>
        <div class="prompt-bar__effort-ends"><span>Faster</span><span>Smarter</span></div>
        <div class="prompt-bar__effort-track" role="slider" tabindex="0" style="--pb-effort-x:${stepAt(effortIndex)};--pb-effort-fill:${fillAt(effortIndex)}">
          <span class="prompt-bar__effort-fill"></span>
          ${opts.efforts.map((l, i) => `<i class="prompt-bar__effort-dot" style="left:${stepAt(i)}"></i>`).join('')}
          <span class="prompt-bar__effort-thumb"></span>
        </div>
      `;
      const track = menuEl.querySelector('.prompt-bar__effort-track');
      const fromPtr = (e) => {
        const rect = track.getBoundingClientRect();
        const k = (e.clientX - rect.left - EDGE) / Math.max(1, rect.width - 2 * EDGE);
        setEffort(Math.round(k * (opts.efforts.length - 1)));
      };
      track.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        try { track.setPointerCapture(e.pointerId); } catch {}
        fromPtr(e);
      });
      track.addEventListener('pointermove', (e) => {
        if (e.buttons & 1) fromPtr(e);
      });
      return;
    }

    const list = getList(kind);
    const cursor = Math.min(active, Math.max(0, list.length - 1));
    const glow = document.createElement('span');
    glow.className = 'prompt-bar__glow';
    menuEl.appendChild(glow);

    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'prompt-bar__empty';
      empty.textContent = 'No matches';
      menuEl.appendChild(empty);
      return;
    }

    const rowNodes = [];
    list.forEach((row, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'prompt-bar__row';
      btn.setAttribute('aria-selected', i === cursor ? 'true' : 'false');
      if (kind === 'at' && row.icon) {
        const ic = document.createElement('span');
        ic.className = 'prompt-bar__row-icon';
        ic.innerHTML = row.icon;
        btn.appendChild(ic);
      }
      const nm = document.createElement('span');
      nm.className = 'prompt-bar__row-name';
      nm.textContent = row.name;
      btn.appendChild(nm);
      if (row.description) {
        const desc = document.createElement('span');
        desc.className = 'prompt-bar__row-desc';
        desc.textContent = row.description;
        btn.appendChild(desc);
      }
      btn.addEventListener('pointerenter', () => {
        active = i;
        glow.style.top = `${btn.offsetTop}px`;
        glow.style.height = `${btn.offsetHeight}px`;
        glow.style.opacity = '1';
      });
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      btn.addEventListener('click', () => pickRow(row, kind));
      menuEl.appendChild(btn);
      rowNodes.push(btn);
    });

    requestAnimationFrame(() => {
      const activeRow = rowNodes[cursor];
      if (activeRow) {
        glow.style.top = `${activeRow.offsetTop}px`;
        glow.style.height = `${activeRow.offsetHeight}px`;
        glow.style.opacity = '1';
      }
    });
  };

  const render = () => {
    applyVars();
    const maxed = isMaxed();
    if (maxed) {
      root.setAttribute('data-max', '');
      fieldEl.setAttribute('data-max', '');
      startSparks();
    } else {
      root.removeAttribute('data-max');
      fieldEl.removeAttribute('data-max');
      stopSparks();
    }

    if (opts.busy) root.setAttribute('data-busy', '');
    else root.removeAttribute('data-busy');

    const canSend = draft.trim().length > 0 || attachments.length > 0;
    const armed = opts.busy || canSend;
    sendBtn.disabled = !armed;
    if (armed) sendBtn.setAttribute('data-armed', '');
    else sendBtn.removeAttribute('data-armed');
    sendBtn.setAttribute('aria-label', opts.busy ? 'Stop' : 'Send');

    if (plusOpen) plusBtn.setAttribute('data-on', '');
    else plusBtn.removeAttribute('data-on');

    const level = opts.efforts[effortIndex] ?? '';
    effortBtn.hidden = opts.efforts.length === 0;
    effortBtn.innerHTML = `${ICONS.spark}<span>${level}</span>`;
    if (effortOpen) effortBtn.setAttribute('data-on', '');
    else effortBtn.removeAttribute('data-on');
    if (maxed) effortBtn.setAttribute('data-max', '');
    else effortBtn.removeAttribute('data-max');

    renderChips();
    renderMenu();
    autoResize();
  };

  const send = () => {
    const canSend = draft.trim().length > 0 || attachments.length > 0;
    if (!canSend || opts.busy) return;
    const text = draft.trim();
    const att = [...attachments];
    const effort = opts.efforts[effortIndex] ?? '';
    draft = '';
    textarea.value = '';
    attachments = [];
    dismissed = false;
    closeMenus();
    render();
    opts.onSend?.(text, { attachments: att, effort });
    focusInput();
  };

  // Events
  textarea.addEventListener('input', () => {
    draft = textarea.value;
    typingEnergy = Math.min(1.6, typingEnergy + 0.22);
    typingStrokes = Math.min(4, typingStrokes + 1);
    dismissed = false;
    plusOpen = false;
    effortOpen = false;
    active = 0;
    render();
  });

  textarea.addEventListener('keydown', (e) => {
    const kind = getOpenKind();
    const list = kind ? getList(kind) : [];
    if (kind && list.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length;
        renderMenu();
        return;
      }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault();
        pickRow(list[Math.min(active, list.length - 1)], kind);
        return;
      }
    }
    if (e.key === 'Escape' && kind) {
      e.preventDefault();
      dismissed = true;
      closeMenus();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send();
    }
  });

  plusBtn.addEventListener('mousedown', (e) => e.preventDefault());
  plusBtn.addEventListener('click', () => {
    effortOpen = false;
    active = 0;
    plusOpen = !plusOpen;
    render();
    focusInput();
  });

  effortBtn.addEventListener('mousedown', (e) => e.preventDefault());
  effortBtn.addEventListener('click', () => {
    plusOpen = false;
    effortOpen = !effortOpen;
    render();
    focusInput();
  });

  sendBtn.addEventListener('mousedown', (e) => e.preventDefault());
  sendBtn.addEventListener('pointerdown', (e) => {
    if (e.button === 0 && !sendBtn.disabled) sendBtn.setAttribute('data-pressed', '');
  });
  const unpress = () => sendBtn.removeAttribute('data-pressed');
  sendBtn.addEventListener('pointerup', unpress);
  sendBtn.addEventListener('pointercancel', unpress);
  sendBtn.addEventListener('pointerleave', unpress);
  sendBtn.addEventListener('click', () => {
    if (opts.busy) opts.onStop?.();
    else send();
  });

  fieldEl.addEventListener('click', focusInput);

  const onDocDown = (e) => {
    if (!root.contains(e.target)) closeMenus();
  };
  document.addEventListener('pointerdown', onDocDown);

  render();

  return {
    update(nextOpts = {}) {
      const prevBusy = opts.busy;
      opts = { ...opts, ...nextOpts };
      if (Boolean(opts.busy) !== Boolean(prevBusy)) {
        animateMorph(opts.busy ? 1 : 0);
      }
      render();
    },
    addAttachment(name) {
      if (name && !attachments.includes(name)) {
        attachments = [...attachments, name];
        render();
      }
    },
    clearAttachments() {
      attachments = [];
      render();
    },
    destroy() {
      stopSparks();
      cancelAnimationFrame(morphRaf);
      document.removeEventListener('pointerdown', onDocDown);
      if (root.parentNode) root.parentNode.removeChild(root);
    }
  };
}
