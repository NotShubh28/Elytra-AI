const SIDES = ['bottom', 'top', 'left', 'right'];
const EDGE = 12;
const HOP = 0.4;
const HOP_TIME = 0.38;

const THEMES = {
  dark: {
    '--dock-panel': 'rgba(10, 10, 12, 0.78)',
    '--dock-panel-edge': 'rgba(255, 255, 255, 0.1)',
    '--dock-panel-highlight': 'rgba(255, 255, 255, 0.08)',
    '--dock-panel-shadow': '0 22px 44px -20px rgba(0, 0, 0, 0.9), 0 6px 16px -8px rgba(0, 0, 0, 0.7)',
    '--dock-tile': 'linear-gradient(180deg, #18181b 0%, #09090b 100%)',
    '--dock-tile-edge': 'rgba(255, 255, 255, 0.1)',
    '--dock-tile-highlight': 'rgba(255, 255, 255, 0.12)',
    '--dock-tile-shadow': '0 4px 12px -4px rgba(0, 0, 0, 0.85)',
    '--dock-ink': '#f4f4f5',
    '--dock-label': '#111114',
    '--dock-label-ink': '#f4f4f5',
    '--dock-dot': 'rgba(255, 255, 255, 0.85)',
    '--dock-separator': 'rgba(255, 255, 255, 0.12)',
    '--dock-press': 'brightness(0.75)'
  }
};

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));
const hasBadge = (badge) => badge !== undefined && badge !== null && badge !== false && badge !== 0;

export function createDock(container, initialOptions = {}) {
  let opts = {
    items: [],
    position: 'bottom',
    theme: 'dark',
    baseItemSize: 48,
    magnification: 68,
    distance: 180,
    panelHeight: 64,
    gap: 10,
    roundness: 0.5,
    spring: { mass: 0.1, stiffness: 150, damping: 12 },
    bounce: true,
    tiles: true,
    showLabels: true,
    showIndicators: true,
    showBadges: true,
    badgeColor: '#ff453a',
    accentColor: '#ffffff',
    ...initialOptions
  };

  const side = SIDES.includes(opts.position) ? opts.position : 'bottom';
  const vertical = side === 'left' || side === 'right';
  const root = document.createElement('div');
  root.className = `dock dock--${side}${opts.tiles ? '' : ' dock--bare'}`;
  root.setAttribute('role', 'toolbar');
  root.setAttribute('aria-label', 'Dock');
  root.setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal');
  container.appendChild(root);

  let itemNodes = [];
  let fit = 1;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const motion = new Map();
  const pointer = { x: 0, y: 0, inside: false };
  let focused = -1;
  let raf = 0;
  let last = 0;
  let alive = true;

  const getScaled = () => {
    const rawBase = Math.max(16, opts.baseItemSize);
    const rawPeak = Math.max(rawBase, opts.magnification);
    const rawThickness = Math.max(rawBase, opts.panelHeight);
    const rawGap = Math.max(0, opts.gap);
    return {
      base: rawBase * fit,
      peak: rawPeak * fit,
      thickness: rawThickness * fit,
      gap: rawGap * fit,
      distance: Math.max(1, opts.distance) * fit,
      mass: Math.max(0.01, opts.spring?.mass ?? 0.1),
      stiffness: Math.max(1, opts.spring?.stiffness ?? 150),
      damping: Math.max(0, opts.spring?.damping ?? 12),
      rawBase,
      rawPeak,
      rawThickness,
      rawGap
    };
  };

  const applyRootStyles = () => {
    const s = getScaled();
    const tokens = { ...(THEMES[opts.theme] ?? THEMES.dark), '--dock-accent': opts.accentColor, '--dock-badge': opts.badgeColor };
    Object.entries(tokens).forEach(([k, v]) => root.style.setProperty(k, v));
    root.style.setProperty('--dock-base', `${s.base}px`);
    root.style.setProperty('--dock-thickness', `${s.thickness}px`);
    root.style.setProperty('--dock-gap', `${s.gap}px`);
    root.style.setProperty('--dock-pad', `${(s.thickness - s.base) / 2}px`);
    root.style.setProperty('--dock-reach', `${s.peak - s.base}px`);
    root.style.setProperty('--dock-round', String(clamp(opts.roundness, 0, 1)));
  };

  const entry = (index) => {
    let state = motion.get(index);
    if (!state) {
      state = {
        size: getScaled().base,
        velocity: 0,
        lift: 0,
        rise: 0,
        launch: 0,
        gravity: 0,
        hopping: false,
        drawn: '',
        node: null
      };
      motion.set(index, state);
    }
    return state;
  };

  const hop = (index) => {
    const node = itemNodes[index];
    if (reduce || !opts.bounce || !node) return;
    const state = entry(index);
    if (state.hopping) return;
    const height = state.size * HOP;
    state.gravity = (8 * height) / (HOP_TIME * HOP_TIME);
    state.launch = (state.gravity * HOP_TIME) / 2;
    state.rise = state.launch;
    state.hopping = true;
    node.setAttribute('data-hop', '');
    wake();
  };

  const renderItems = () => {
    root.innerHTML = '';
    itemNodes = [];
    opts.items.forEach((item, index) => {
      if (item?.separator) {
        const sep = document.createElement('span');
        sep.className = 'dock-separator';
        sep.setAttribute('aria-hidden', 'true');
        root.appendChild(sep);
        itemNodes.push(null);
        return;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `dock-item${item.className ? ` ${item.className}` : ''}`;
      if (item.active) btn.setAttribute('data-active', '');
      btn.setAttribute('aria-label', item.label || '');

      const tile = document.createElement('span');
      tile.className = 'dock-tile';
      const face = document.createElement('span');
      face.className = 'dock-face';
      face.innerHTML = item.icon || '';
      tile.appendChild(face);

      if (opts.showBadges && hasBadge(item.badge)) {
        const badge = document.createElement('span');
        badge.className = 'dock-badge';
        if (item.badge !== true) badge.textContent = String(item.badge);
        tile.appendChild(badge);
      }
      btn.appendChild(tile);

      if (opts.showIndicators && item.active) {
        const dot = document.createElement('span');
        dot.className = 'dock-dot';
        dot.setAttribute('aria-hidden', 'true');
        btn.appendChild(dot);
      }

      if (opts.showLabels && item.label) {
        const lbl = document.createElement('span');
        lbl.className = 'dock-label';
        lbl.setAttribute('aria-hidden', 'true');
        lbl.textContent = item.label;
        btn.appendChild(lbl);
      }

      btn.addEventListener('click', () => {
        hop(index);
        item.onClick?.();
      });
      btn.addEventListener('focus', () => {
        if (btn.matches(':focus-visible')) {
          focused = index;
          wake();
        }
      });
      btn.addEventListener('blur', () => {
        focused = -1;
        wake();
      });

      root.appendChild(btn);
      itemNodes.push(btn);
    });
    applyRootStyles();
    wake();
  };

  let lastBase = getScaled().base;
  const tick = (now) => {
    raf = 0;
    if (!alive) return;
    const s = getScaled();
    const dt = Math.min(1 / 30, Math.max(0.001, (now - last) / 1000));
    last = now;

    if (s.base !== lastBase) {
      const ratio = s.base / lastBase;
      motion.forEach((st) => {
        st.size *= ratio;
        st.velocity *= ratio;
      });
      lastBase = s.base;
    }

    const rect = root.getBoundingClientRect();
    const center = vertical ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
    const spans = opts.items.map((item) => (item?.separator ? 1 : s.base));
    let cursor = -(spans.reduce((sum, sp) => sum + sp, 0) + s.gap * Math.max(0, spans.length - 1)) / 2;
    const rest = spans.map((sp) => {
      const mid = cursor + sp / 2;
      cursor += sp + s.gap;
      return mid;
    });

    let focus = null;
    if (pointer.inside) focus = (vertical ? pointer.y : pointer.x) - center;
    else if (rest[focused] !== undefined) focus = rest[focused];

    const steps = Math.max(1, Math.ceil(dt * 240));
    const h = dt / steps;
    const k = s.stiffness / s.mass;
    const c = s.damping / s.mass;
    let moving = false;

    opts.items.forEach((item, index) => {
      const node = itemNodes[index];
      if (!node || item?.separator) return;
      const state = entry(index);
      const reach = focus === null ? 1 : Math.abs(focus - rest[index]) / s.distance;
      const target = s.base + (s.peak - s.base) * (reach < 1 ? Math.cos((reach * Math.PI) / 2) ** 2 : 0);

      if (reduce) {
        state.size = target;
        state.velocity = 0;
      } else {
        for (let i = 0; i < steps; i++) {
          state.velocity = (state.velocity + h * k * (target - state.size)) / (1 + h * c + h * h * k);
          state.size += state.velocity * h;
          if (!state.hopping) continue;
          state.rise -= state.gravity * h;
          state.lift += state.rise * h;
          if (state.lift > 0) continue;
          state.lift = 0;
          state.rise *= -0.36;
          if (state.rise < state.launch * 0.2) {
            state.rise = 0;
            state.hopping = false;
            node.removeAttribute('data-hop');
          }
        }
      }

      if (Math.abs(state.velocity) < 0.01 && Math.abs(target - state.size) < 0.01) {
        state.size = target;
        state.velocity = 0;
      } else {
        moving = true;
      }
      if (state.hopping) moving = true;

      const size = Math.max(1, state.size);
      const drawn = `${size.toFixed(2)} ${state.lift.toFixed(2)} ${side}`;
      if (drawn === state.drawn && node === state.node) return;
      state.drawn = drawn;
      state.node = node;
      const lift = side === 'bottom' || side === 'right' ? -state.lift : state.lift;
      const tile = node.firstElementChild;
      node.style.width = `${size}px`;
      node.style.height = `${size}px`;
      if (tile) {
        tile.style.transform = `translate(${vertical ? `${lift}px, 0` : `0, ${lift}px`}) scale(${size / s.base})`;
      }
    });

    if (moving) raf = requestAnimationFrame(tick);
  };

  function wake() {
    if (raf || !alive) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  const measure = () => {
    const s = getScaled();
    const totalLen =
      opts.items.reduce((sum, item) => sum + (item?.separator ? 1 : s.rawBase), 0) +
      s.rawGap * Math.max(0, opts.items.length - 1) +
      s.rawThickness -
      s.rawBase +
      (s.rawPeak - s.rawBase);
    const room = (vertical ? window.innerHeight : window.innerWidth) - EDGE * 2;
    fit = totalLen > 0 ? Math.min(1, Math.max(0.4, room / totalLen)) : 1;
    applyRootStyles();
    wake();
  };

  const onMove = (e) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.inside = true;
    wake();
  };
  const onLeave = () => {
    pointer.inside = false;
    wake();
  };

  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerdown', onMove);
  root.addEventListener('pointerleave', onLeave);
  root.addEventListener('pointercancel', onLeave);
  window.addEventListener('resize', measure);

  renderItems();
  measure();

  return {
    update(nextOpts = {}) {
      opts = { ...opts, ...nextOpts };
      renderItems();
      measure();
    },
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerdown', onMove);
      root.removeEventListener('pointerleave', onLeave);
      root.removeEventListener('pointercancel', onLeave);
      window.removeEventListener('resize', measure);
      if (root.parentNode) root.parentNode.removeChild(root);
    }
  };
}
