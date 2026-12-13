/* Momentum — app shell: navigation, router, theme, global search, seed data */
(function (global) {
  'use strict';

  const H = s => Utils.escapeHtml(s);

  const APP_VERSION = '2.24.3';

  /* v2.22.0: navigation groups follow the approved design spec and use
     Lucide icon names (rendered by js/icons.js) instead of emoji. */
  const NAV = [
    { section: 'Overview' },
    { id: 'dashboard', icon: 'home', label: 'Dashboard' },
    { id: 'daily', icon: 'calendar', label: 'My day' },
    { id: 'tasks', icon: 'list-checks', label: 'To-do list' },
    { section: 'Plan' },
    { id: 'board', icon: 'clipboard-list', label: 'Assignment board' },
    { id: 'dates', icon: 'calendar-days', label: 'Calendar & dates' },
    { id: 'agenda', icon: 'clipboard-check', label: 'Agenda' },
    { id: 'personal', icon: 'home', label: 'Home & other tasks' },
    { section: 'School' },
    { id: 'classes', icon: 'book-open', label: 'My classes' },
    { id: 'exams', icon: 'file-text', label: 'Tests & projects' },
    { id: 'activities', icon: 'trophy', label: 'Clubs & events' },
    { section: 'Study' },
    { id: 'study', icon: 'graduation-cap', label: 'Study Studio' },
    { id: 'notes', icon: 'file-text', label: 'Notes & docs' },
    { section: 'Insights' },
    { id: 'analytics', icon: 'bar-chart-3', label: 'My progress' }
  ];

  const NAV_COLLAPSE_KEY = 'momentum.navCollapsed';
  function collapsedSections() {
    try { return JSON.parse(localStorage.getItem(NAV_COLLAPSE_KEY) || '{}'); } catch (_) { return {}; }
  }
  function saveCollapsedSections(map) {
    try { localStorage.setItem(NAV_COLLAPSE_KEY, JSON.stringify(map)); } catch (_) {}
  }
  const COMPACT_KEY = 'momentum.compactSidebar';
  function compactOn() {
    try { return localStorage.getItem(COMPACT_KEY) === '1'; } catch (_) { return false; }
  }
  function applyCompact() {
    document.body.classList.toggle('sidebar-compact', compactOn());
    const btn = document.getElementById('compactToggle');
    if (btn) {
      btn.setAttribute('aria-pressed', compactOn() ? 'true' : 'false');
      const ic = btn.querySelector('[data-icon]');
      if (ic && global.Icon) {
        ic.removeAttribute('data-icon-done');
        ic.setAttribute('data-icon', compactOn() ? 'panel-left-open' : 'panel-left-close');
        ic.innerHTML = global.Icon.svg(compactOn() ? 'panel-left-open' : 'panel-left-close', 16);
        ic.dataset.iconDone = '1';
      }
    }
  }

  let currentView = 'dashboard';
  let currentNav = 'dashboard'; /* nav identity — 'personal' renders 'tasks' but is its own sidebar item */

  function closeSidebar() {
    const sidebar = document.getElementById('sidebar');
    const menuBtn = document.getElementById('menuBtn');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (sidebar) sidebar.classList.remove('open');
    if (menuBtn) {
      menuBtn.setAttribute('aria-expanded', 'false');
      menuBtn.setAttribute('aria-label', 'Open navigation');
      menuBtn.title = 'Open navigation';
    }
    if (backdrop) backdrop.hidden = true;
  }

  function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    const open = !sidebar.classList.contains('open');
    if (open) sidebar.classList.add('open');
    else sidebar.classList.remove('open');
    const menuBtn = document.getElementById('menuBtn');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (menuBtn) {
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
      menuBtn.title = open ? 'Close navigation' : 'Open navigation';
    }
    if (backdrop) backdrop.hidden = !open;
  }

  function syncMobileNav() {
    const nav = document.getElementById('mobileNav');
    if (!nav) return;
    nav.querySelectorAll('[data-mobile-view]').forEach(btn => {
      const active = btn.dataset.mobileView === currentView;
      btn.classList.toggle('active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
  }

  function buildNav() {
    const nav = document.getElementById('sideNav');
    const state = Store.get();
    const overdue = Priority.stats(state).overdue;
    const collapsed = collapsedSections();
    const compact = compactOn();
    let openSection = null;
    nav.innerHTML = NAV.map(item => {
      if (item.section) {
        openSection = item.section;
        const isCollapsed = collapsed[item.section] === true;
        return `<button type="button" class="nav-section ${isCollapsed ? 'collapsed' : ''}" data-section="${H(item.section)}"` +
          ` aria-expanded="${isCollapsed ? 'false' : 'true'}" title="${H(item.section)}"><span class="nav-section-label">${H(item.section)}</span>` +
          `<span class="nav-section-chevron" data-icon="${isCollapsed ? 'chevron-right' : 'chevron-down'}" data-size="13"></span></button>`;
      }
      const hide = compact || (openSection && collapsed[openSection] === true) ? ' hidden' : '';
      const badge = item.id === 'tasks' && overdue ? `<span class="nav-badge">${overdue}</span>` : '';
      return `<button class="nav-item${hide} ${item.id === currentNav ? 'active' : ''}" data-view="${item.id}" data-section="${H(openSection || '')}" aria-label="${H(item.label)}" title="${H(item.label)}">
        <span class="nav-icon" data-icon="${item.icon}" data-size="17"></span><span class="nav-label">${H(item.label)}</span>${badge}</button>`;
    }).join('');
    nav.querySelectorAll('.nav-section').forEach(btn => {
      btn.addEventListener('click', () => {
        const map = collapsedSections();
        const name = btn.dataset.section;
        map[name] = map[name] === true ? false : true;
        saveCollapsedSections(map);
        buildNav();
      });
    });
    if (global.Icon) global.Icon.hydrate(nav);
    nav.querySelectorAll('[data-view]').forEach(btn => {
      btn.type = 'button';
      if (btn.dataset.view === currentNav) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
      btn.addEventListener('click', () => {
        go(btn.dataset.view);
      });
    });
    syncMobileNav();
  }

  function go(view, opts) {
    let titleOverride = null;
    const navId = view;
    if (view === 'personal') {
      view = 'tasks';
      titleOverride = 'Home & other tasks';
      if (Views.tasks.preset) Views.tasks.preset({ status: 'open', cls: 'none', sub: '', mode: 'personal' });
    } else if (view === 'tasks') {
      if (Views.tasks.preset) Views.tasks.preset({ mode: '' });
    }
    if (!Views[view]) view = 'dashboard';
    currentView = view;
    /* v2.24.3: 'personal' renders the tasks view but must stay highlighted as
       its own sidebar item — otherwise the nav selection jumps to "To-do
       list" and Home & other tasks looks like the wrong page. */
    currentNav = navId === 'personal' ? 'personal' : currentView;
    if (global.Music) Music.setScene(view === 'study' ? 'study' : (view === 'dashboard' ? 'home' : 'planner'));
    const host = document.getElementById('viewHost');
    Views[view].render(host);
    if (global.Icon) global.Icon.hydrate(host);
    if (global.Music) Music.syncSettings();
    document.getElementById('topbarTitle').textContent = titleOverride || Views[view].title;
    buildNav();
    closeSidebar();
    host.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }

  function rerender() {
    const host = document.getElementById('viewHost');
    if (!UI.modalIsOpen()) Views[currentView].render(host);
    if (!UI.modalIsOpen() && global.Icon) global.Icon.hydrate(host);
    buildNav();
    updateThemeToggle();
    updateSaveStatus();
  }

  /* ---------- Theme ---------- */
  function setTheme(theme) {
    Store.updateSettings({ theme });
    applyTheme();
  }

  const NIGHT_START = 19;
  const NIGHT_END = 7;

  function effectiveTheme() {
    const t = Store.get().settings.theme || 'light';
    if (t !== 'auto') return t;
    /* The OS preference wins when the device reports one; otherwise fall back
       to the time-of-day heuristic (dark at night, light in the daytime). */
    if (typeof window.matchMedia === 'function') {
      try {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        if (mq && mq.media !== 'not all' && mq.matches) return 'dark';
      } catch (_) {}
    }
    const h = new Date().getHours();
    return (h >= NIGHT_START || h < NIGHT_END) ? 'dark' : 'light';
  }

  function updateThemeToggle() {
    const btn = document.getElementById('themeToggle');
    if (!btn) return;
    const iconEl = document.getElementById('themeToggleIcon');
    const labelEl = document.getElementById('themeToggleLabel');
    const dark = document.documentElement.dataset.theme === 'dark';
    const iconName = dark ? 'sun' : 'moon';
    let label = dark ? 'Light mode' : 'Dark mode';
    const mode = Store.get().settings.theme || 'light';
    if (mode === 'auto') label = dark ? 'Auto \u00b7 night' : 'Auto \u00b7 day';
    if (iconEl && global.Icon) iconEl.innerHTML = global.Icon.svg(iconName, 16);
    if (labelEl) {
      labelEl.textContent = label;
    } else {
      btn.innerHTML = (global.Icon ? global.Icon.svg(iconName, 16) : '') + ' <span>' + label + '</span>';
    }
  }

  let glowWired = false;

  /* Ambient glow: a soft light that follows the cursor (rAF-throttled,
     skipped when the OS asks for reduced motion). Active for every accent. */
  function wireTurquoiseGlow() {
    const de = document.documentElement;
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const glowOff = Store.get().settings.cursorGlow === false;
    if (reduce || glowOff) {
      de.style.removeProperty('--mx');
      de.style.removeProperty('--my');
      return;
    }
    if (glowWired) return;
    glowWired = true;
    let raf = 0;
    document.addEventListener('pointermove', e => {
      if (raf) return;
      raf = (window.requestAnimationFrame || setTimeout)(() => {
        raf = 0;
        de.style.setProperty('--mx', ((e.clientX / window.innerWidth) * 100).toFixed(2) + '%');
        de.style.setProperty('--my', ((e.clientY / window.innerHeight) * 100).toFixed(2) + '%');
      });
    }, { passive: true });
  }

  function hslToHex(h, sat, l) {
    const a = (Math.min(sat, 100) / 100) * Math.min(l, 100) / 100;
    const f = n => {
      const k = (n + h / 30) % 12;
      const c = l / 100 - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
      return Math.round(255 * c).toString(16).padStart(2, '0');
    };
    return '#' + f(0) + f(8) + f(4);
  }

  function customAccentVars() {
    const s = Store.get().settings;
    const ca = s.customAccent || { h1: 265, h2: 190, gradient: false };
    const h1 = ((Math.round(ca.h1) % 360) + 360) % 360;
    const h2 = ((Math.round(ca.h2) % 360) + 360) % 360;
    const dark = effectiveTheme() === 'dark';
    const main = dark ? hslToHex(h1, 85, 72) : hslToHex(h1, 65, 45);
    const strong = dark ? hslToHex(h1, 90, 84) : hslToHex(h1, 72, 38);
    const soft = dark ? 'hsla(' + h1 + ', 85%, 72%, .14)' : 'hsla(' + h1 + ', 65%, 45%, .12)';
    const blendHue = ca.gradient ? h2 : (h1 + 60) % 360;
    const vars = {
      'accent': main,
      'accent-strong': strong,
      'accent-soft': soft,
      'aurora-1': 'hsla(' + h1 + ', 85%, 65%, .18)',
      'aurora-2': 'hsla(' + blendHue + ', 85%, 65%, .12)',
      'aurora-3': 'hsla(' + ((blendHue + 60) % 360) + ', 80%, 62%, .13)',
      'glow': dark ? 'hsla(' + h1 + ', 90%, 75%, .13)' : 'hsla(' + h1 + ', 85%, 60%, .11)',
      'grad-a': 'hsl(' + h1 + ', 85%, 62%)',
      'grad-b': 'hsl(' + (ca.gradient ? h2 : h1) + ', ' + (ca.gradient ? 85 : 90) + '%, ' + (ca.gradient ? 62 : 78) + '%)'
    };
    return { vars, h1, h2, gradient: ca.gradient === true };
  }

  function applyTheme() {
    const settings = Store.get().settings;
    const root = document.documentElement;
    root.dataset.theme = effectiveTheme();
    const accent = settings.accent || 'indigo';
    root.dataset.accent = accent;
    root.dataset.cursorGlow = settings.cursorGlow === true ? 'on' : 'off';
    root.dataset.aurora = settings.aurora === true ? 'on' : 'off';
    const CUSTOM_PROPS = ['--accent', '--accent-strong', '--accent-soft', '--aurora-1', '--aurora-2', '--aurora-3', '--glow', '--grad-a', '--grad-b'];
    if (accent === 'custom') {
      const cv = customAccentVars();
      CUSTOM_PROPS.forEach(name => root.style.setProperty(name, cv.vars[name.slice(2)]));
      root.dataset.grad = cv.gradient ? '1' : '0';
    } else {
      CUSTOM_PROPS.forEach(name => root.style.removeProperty(name));
      root.dataset.grad = '0';
    }
    updateThemeToggle();
    wireTurquoiseGlow();
    applyFavicon();
  }

  /* ---------- Dynamic favicon (matches accent + light/dark) ---------- */
  const FAVICON_COLORS = {
    indigo:    { light: ['#4f46e5', '#6366f1'], dark: ['#6366f1', '#818cf8'] },
    turquoise: { light: ['#0f766e', '#0d9488'], dark: ['#2dd4bf', '#5eead4'] },
    violet:    { light: ['#6d28d9', '#7c3aed'], dark: ['#a78bfa', '#c4b5fd'] },
    sunset:    { light: ['#c2410c', '#ea580c'], dark: ['#fb923c', '#fdba74'] },
    ocean:     { light: ['#0369a1', '#0284c7'], dark: ['#38bdf8', '#7dd3fc'] },
    rose:      { light: ['#be123c', '#e11d48'], dark: ['#fb7185', '#fda4af'] },
  };

  function applyFavicon() {
    try {
      const settings = Store.get().settings;
      const accent = settings.accent || 'indigo';
      let pair;
      if (accent === 'custom') {
        const cv = customAccentVars();
        const dark = effectiveTheme() === 'dark';
        pair = dark
          ? [hslToHex(cv.h1, 85, 72), hslToHex(cv.gradient ? cv.h2 : cv.h1, 90, 84)]
          : [hslToHex(cv.h1, 65, 45), hslToHex(cv.gradient ? cv.h2 : cv.h1, 65, 55)];
      } else {
        pair = (FAVICON_COLORS[accent] || FAVICON_COLORS.indigo)[effectiveTheme() === 'dark' ? 'dark' : 'light'];
      }
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
        + '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
        + '<stop offset="0" stop-color="' + pair[0] + '"/><stop offset="1" stop-color="' + pair[1] + '"/>'
        + '</linearGradient></defs>'
        + '<rect width="100" height="100" rx="22" fill="url(#g)"/>'
        + '<path d="M58 8 L26 56 H45 L40 92 L74 40 H52 Z" fill="#fff"/></svg>';
      let link = document.querySelector('link[rel="icon"]');
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.type = 'image/svg+xml';
      link.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
    } catch (e) { /* favicon is cosmetic — never block boot */ }
  }

  /* ---------- Global search (Ctrl+K) ---------- */
  function openSearch() {
    const overlay = document.getElementById('searchOverlay');
    overlay.classList.remove('hidden');
    const input = document.getElementById('searchInput');
    input.value = '';
    renderSearch('');
    setTimeout(() => input.focus(), 40);
  }

  function closeSearch() {
    document.getElementById('searchOverlay').classList.add('hidden');
  }

  function renderSearch(q) {
    const state = Store.get();
    const root = document.getElementById('searchResults');
    const query = q.trim().toLowerCase();
    if (!query) {
      root.innerHTML = `<div class="empty" style="margin:8px"><span class="empty-icon" data-icon="search" data-size="22"></span>Search tasks, classes, events, and dates.</div>`;
    if (global.Icon) global.Icon.hydrate(root);
      return;
    }
    const results = [];
    state.tasks.forEach(t => {
      const hay = (t.title + ' ' + t.description + ' ' + t.notes + ' ' + t.tags.join(' ')).toLowerCase();
      if (hay.includes(query)) results.push({ kind: 'Task', title: t.title, sub: t.dueDate ? Utils.fmtDateSmart(t.dueDate) : 'no deadline', go: () => UI.openTaskViewer(t.id) });
    });
    state.classes.forEach(c => {
      const hay = [c.name, c.teacher, c.room, c.period].join(' ').toLowerCase();
      if (hay.includes(query)) results.push({ kind: 'Class', title: c.icon + ' ' + c.name, sub: [c.period, c.room].filter(Boolean).join(' · ') || 'class', go: () => { Views.classes.selectClass(c.id); go('classes'); } });
    });
    state.events.forEach(e => {
      const hay = [e.title, e.location, e.notes, e.date].join(' ').toLowerCase();
      if (hay.includes(query)) results.push({ kind: e.kind === 'key-date' ? 'Important date' : 'Event', title: (e.icon || '⭐') + ' ' + e.title, sub: Utils.fmtDateSmart(e.date), go: () => go(e.kind === 'key-date' ? 'dates' : 'activities') });
    });
    state.breaks.forEach(b => {
      if ((b.name + ' ' + b.start + ' ' + b.end).toLowerCase().includes(query)) results.push({ kind: 'School break', title: b.name, sub: Utils.fmtDateSmart(b.start) + ' – ' + Utils.fmtDateSmart(b.end), go: () => go('settings') });
    });
    state.categories.forEach(c => {
      if (c.name.toLowerCase().includes(query)) results.push({ kind: 'Category', title: `${c.icon} ${c.name}`, sub: 'category', go: () => { closeSearch(); go('settings'); } });
    });

    if (!results.length) {
      root.innerHTML = `<div class="empty" style="margin:8px"><span class="empty-icon" data-icon="search-x" data-size="22"></span>No matches for “${H(q)}”.</div>`;
    if (global.Icon) global.Icon.hydrate(root);
      return;
    }
    root.innerHTML = '';
    results.slice(0, 25).forEach(r => {
      const btn = document.createElement('button');
      btn.className = 'search-result';
      btn.innerHTML = `<span class="sr-kind">${H(r.kind)}</span><span class="grow"><div class="sr-title">${H(r.title)}</div><div class="sr-sub">${H(r.sub)}</div></span>`;
      btn.addEventListener('click', () => { closeSearch(); r.go(); });
      root.appendChild(btn);
    });
  }

  /* ---------- Sample data (first run / optional) ---------- */
  const SAMPLE_CLASS_IDS = ['cls-sci', 'cls-pe', 'cls-strings', 'cls-math', 'cls-reading', 'cls-la', 'cls-ss'];

  /* Only the owner profile keeps the built-in sample classes. Everyone else
     gets a completely fresh planner: sample classes and the sample break are
     removed on login (unless they chose "Load sample data" themselves). */
  function purgeSample(profile) {
    if (!profile || profile.keepSample) return;
    const state = Store.get();
    if (state.settings.sampleKept) return;
    const classes = state.classes.filter(c => !SAMPLE_CLASS_IDS.includes(c.id));
    const breaks = state.breaks.filter(b => b.name !== 'Winter break');
    if (classes.length === state.classes.length && breaks.length === state.breaks.length) return;
    Store.update(s => { s.classes = classes; s.breaks = breaks; }, { type: 'sample-purged' });
  }

  function seedIfEmpty(profile) {
    const state = Store.get();
    if (!profile || !profile.keepSample) {
      /* Fresh start: no sample tasks, classes, teachers, events or breaks —
         just the category framework. */
      if (!state.categories.length) seedCategories();
      state.settings.seeded = true;
      state.settings.lastVersion = APP_VERSION;
      Store.persist();
      return;
    }
    if (state.settings.seeded || state.tasks.length || state.categories.length) {
      state.settings.seeded = true;
      Store.persist();
      return;
    }
    loadSampleData();
    state.settings.seeded = true;
    state.settings.lastVersion = APP_VERSION;
    Store.persist();
  }

  /* Upgrade notice: when a returning user opens a newer version, offer the
     school sample content so new features are visible with their old data. */
  function maybeShowUpgrade() {
    const s = Store.get().settings;
    if (!s.seeded || s.lastVersion === APP_VERSION) return;
    Store.updateSettings({ lastVersion: APP_VERSION });
    const hasSchool = Store.get().classes.length > 0;
    const freshStart = () => {
      const fresh = Storage.emptyState();
      fresh.settings = { ...Store.get().settings, seeded: true };
      Store.replaceState(fresh);
      App.loadSampleData();
      UI.closeModal();
      App.go('dashboard');
      UI.toast('success', 'Fresh start ready', 'Your dashboard now shows the school portal with your period schedule.');
    };
    UI.openModal({
      title: '\u{1F44B} Welcome to Momentum v' + APP_VERSION,
      body: `
        <p style="margin-top:0;color:var(--text-2)">Momentum is now a <strong>school portal</strong>: your class periods sit on the left of the dashboard, with your to-do list, exams, important dates and a calendar below.</p>
        <div class="detail-section">
          <h4>New in this version</h4>
          <ul style="margin:0;padding-left:18px;color:var(--text-2);line-height:1.7">
            <li><strong>School-portal dashboard</strong> \u2014 period schedule panel, to-do list, exams, dates, calendar</li>
            <li><strong>Auto day/night theme</strong> \u2014 light in the daytime, dark at night</li>
            <li><strong>Smarter workload balancing</strong> \u2014 avoids days packed with activities</li>
            <li><strong>Recurring events</strong>, <strong>weekly review</strong>, conflict warnings</li>
          </ul>
        </div>
        ${hasSchool
          ? '<p class="muted small" style="margin-bottom:0"><strong>Start fresh</strong> replaces the old sample data with the new school sample (your real schedule). Choose <em>Keep my data</em> if you have added your own tasks.</p>'
          : '<p class="muted small" style="margin-bottom:0">You can always load samples later from Settings \u2192 Danger zone.</p>'}`,
      buttons: [
        { label: 'Keep my data', class: 'btn-ghost', onClick: () => UI.closeModal() },
        hasSchool
          ? { label: '\u{1F504} Start fresh with the new sample', class: 'btn-primary', onClick: freshStart }
          : {
              label: '\u{1F4DA} Load school sample data', class: 'btn-primary',
              onClick: () => {
                App.loadSampleData();
                UI.closeModal();
                App.go('dashboard');
                UI.toast('success', 'School sample data loaded', 'Explore My classes, Balance workload, and Tests & projects.');
              }
            }
      ]
    });
  }

  function seedCategories() {
    const cats = [
      { id: 'cat-school', name: 'Schoolwork & Homework', color: '#3b82f6', icon: '📚' },
      { id: 'cat-study', name: 'Studying & Exam Prep', color: '#8b5cf6', icon: '🎓' },
      { id: 'cat-projects', name: 'Projects & Assignments', color: '#ec4899', icon: '📝' },
      { id: 'cat-extracurricular', name: 'Extracurricular Activities', color: '#10b981', icon: '🏆' },
      { id: 'cat-personal', name: 'Personal Responsibilities', color: '#f59e0b', icon: '❤️' },
      { id: 'cat-household', name: 'Household Tasks', color: '#14b8a6', icon: '🧹' },
      { id: 'cat-hobbies', name: 'Hobbies', color: '#6366f1', icon: '🎨' },
      { id: 'cat-goals', name: 'Long-Term Goals', color: '#8b5cf6', icon: '🎯' },
      { id: 'cat-misc', name: 'Miscellaneous', color: '#64748b', icon: '🏷️' }
    ];
    cats.forEach(c => Store.saveCategory(c));
  }

  function loadSampleData() {
    const today = Utils.todayStr();
    seedCategories();

    const weekdays = [1, 2, 3, 4, 5];
    const daily = (start, end) => weekdays.map(day => ({ day, start, end }));
    /* Sample schedule is fully fictional (v2.13.0 privacy cleanup) —
       invented teachers/rooms so a public demo never shows real people. */
    const classes = [
      { id: 'cls-sci', name: 'Science 6', teacher: 'Dr. Meadow', room: 'Room 214', period: '01', color: '#14b8a6', icon: '🧪', slots: daily('08:15', '09:01') },
      { id: 'cls-pe', name: 'PE 6th', teacher: 'Coach Rivers', room: 'Gym', period: '02', color: '#10b981', icon: '🏃', slots: daily('09:01', '09:55') },
      { id: 'cls-strings', name: 'Concert Orchestra', teacher: 'Mr. Ellison', room: 'Room 118', period: '03', color: '#8b5cf6', icon: '🎻', slots: daily('09:55', '10:41') },
      { id: 'cls-math', name: 'Course 3 Math', teacher: 'Mrs. Calloway', room: 'Room 301', period: '04', color: '#3b82f6', icon: '➗', slots: daily('10:41', '11:57') },
      { id: 'cls-reading', name: 'Reading 6', teacher: 'Ms. Hartwell', room: 'Room 126', period: '05', color: '#f59e0b', icon: '📖', slots: daily('11:57', '12:43') },
      { id: 'cls-la', name: 'Language Arts 6', teacher: 'Ms. Hartwell', room: 'Room 126', period: '06', color: '#f97316', icon: '✏️', slots: daily('12:43', '13:29') },
      { id: 'cls-ss', name: 'Social Studies 6', teacher: 'Mr. Whitaker', room: 'Room 130', period: '07', color: '#eab308', icon: '🌍', slots: daily('13:29', '14:15') },
    ];
    classes.forEach(c => Store.saveClass(c));

    Store.saveBreak({
      name: 'Winter break',
      start: Utils.addMonths(today, 1).slice(0, 8) + '20',
      end: Utils.addMonths(Utils.addMonths(today, 1), 1).slice(0, 8) + '02'
    });
  }

  /* ---------- Boot: lock screen first, then the app ---------- */
  function boot() {
    const sp = Auth.sessionProfile();
    if (sp) startApp(sp.id);
    else showLogin();
  }

  let appWired = false;

  function startApp(profileId) {
    const profile = profileId ? Auth.profiles().find(p => p.id === profileId) : Auth.sessionProfile();
    if (!profile) { showLogin(); return; }
    Storage.setProfile(profile.id);
    Timer.init();
    const appEl = document.getElementById('app');
    if (appEl) appEl.style.display = '';
    const lr = document.getElementById('loginRoot');
    if (lr) lr.remove();
    Store.init();
    if (global.Music) Music.syncSettings();
    applyTheme();
    if (!appWired) { wireApp(); appWired = true; }

    const vEl = document.getElementById('appVersion');
    if (vEl) vEl.textContent = 'Momentum v' + APP_VERSION;
    showStorageBanners();
    renderProfileChip(profile);
    const lockBtn = document.getElementById('lockBtn');
    if (lockBtn) {
      lockBtn.style.display = '';
      lockBtn.onclick = () => { Timer.pause(); if (global.Music) Music.stop(); Auth.logout(); boot(); };
    }
    if (!Store.get().settings.userName) Store.updateSettings({ userName: profile.name });
    purgeSample(profile);
    seedIfEmpty(profile);
    renderTimerWidget();
    go('dashboard');
    maybeShowUpgrade();
  }

  function wireApp() {
    if (global.Icon) global.Icon.hydrate(document); /* static shell buttons */
    UI.onModalClosed(rerender); /* refresh the view behind any modal the moment it closes */
    document.getElementById('quickAddBtn').addEventListener('click', () => UI.quickAdd());
    document.getElementById('menuBtn').addEventListener('click', toggleSidebar);
    const mobileNav = document.getElementById('mobileNav');
    if (mobileNav) mobileNav.addEventListener('click', e => {
      const btn = e.target.closest('[data-mobile-view], [data-mobile-action]');
      if (!btn) return;
      if (btn.dataset.mobileAction === 'menu') toggleSidebar();
      else if (btn.dataset.mobileView) go(btn.dataset.mobileView);
    });
    const sidebarBackdrop = document.getElementById('sidebarBackdrop');
    if (sidebarBackdrop) sidebarBackdrop.addEventListener('click', closeSidebar);
    const compactBtn = document.getElementById('compactToggle');
    if (compactBtn) {
      compactBtn.addEventListener('click', () => {
        try { localStorage.setItem(COMPACT_KEY, compactOn() ? '0' : '1'); } catch (_) {}
        applyCompact();
        buildNav();
      });
      applyCompact();
    }
    document.getElementById('assistantBtn').addEventListener('click', () => { if (global.Assistant) Assistant.open(); });
    const settingsSidebarBtn = document.getElementById('settingsSidebarBtn');
    if (settingsSidebarBtn) settingsSidebarBtn.addEventListener('click', () => go('settings'));
    document.getElementById('musicBtn').addEventListener('click', () => {
      if (global.Music) Music.toggle();
    });
    document.getElementById('themeToggle').addEventListener('click', () => {
      setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    });
    document.getElementById('globalSearchBtn').addEventListener('click', openSearch);
    document.getElementById('searchInput').placeholder = 'Search tasks, classes, events, and dates…';
    document.getElementById('searchInput').addEventListener('input', e => renderSearch(e.target.value));
    document.getElementById('searchOverlay').addEventListener('click', e => { if (e.target.id === 'searchOverlay') closeSearch(); });

    document.addEventListener('keydown', e => {
      const isCtrl = e.ctrlKey || e.metaKey;
      if (isCtrl && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
      if (isCtrl && e.key.toLowerCase() === 'n' && !UI.modalIsOpen()) { e.preventDefault(); UI.quickAdd(); }
      if (e.key === 'Escape') {
        if (!document.getElementById('searchOverlay').classList.contains('hidden')) closeSearch();
        else if (UI.modalIsOpen()) UI.closeModal();
        else closeSidebar();
      }
    });

    setInterval(applyTheme, 10 * 60 * 1000);
    Store.subscribe(rerender);
    Store.subscribe(updateSaveStatus);
    if (global.Music) Store.subscribe(() => Music.syncSettings());
    Reminders.start();

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      try {
        navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
          reg.addEventListener('updatefound', () => {
            const nw = reg.installing;
            if (!nw) return;
            nw.addEventListener('statechange', () => {
              if (nw.state === 'installed' && navigator.serviceWorker.controller) {
                UI.toast('info', 'New version ready', 'Tap to reload and update Momentum.', () => window.location.reload());
              }
            });
          });
        }).catch(() => {});
        let hadController = !!navigator.serviceWorker.controller;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (hadController) UI.toast('info', 'Momentum updated', 'A new version took over — reload to see it.', () => window.location.reload());
          hadController = true;
        });
      } catch (e) { /* not available */ }
    }
    Timer.init();
    Timer.onTick(renderTimerWidget);

    window.addEventListener('resize', Utils.debounce(() => {
      if (currentView === 'analytics' && !UI.modalIsOpen()) Views.analytics.render(document.getElementById('viewHost'));
    }, 250));
  }

  /* ---------- Study timer widget ---------- */
  function renderTimerWidget() {
    let root = document.getElementById('timerWidget');
    if (!root) {
      root = document.createElement('div');
      root.id = 'timerWidget';
      root.className = 'timer-widget hidden';
      document.body.appendChild(root);
    }
    const st = Timer.status();
    if (!st.active) { root.classList.add('hidden'); root.innerHTML = ''; return; }
    root.classList.remove('hidden');
    const mm = String(Math.floor(st.elapsedSec / 60)).padStart(2, '0');
    const ss = String(st.elapsedSec % 60).padStart(2, '0');
    root.innerHTML = `
      <div class="timer-main">
        <div class="timer-time">${mm}:${ss}</div>
        <div class="timer-title">${H(st.title)}</div>
      </div>
      <div class="timer-btns">
        <button class="icon-btn" data-tt title="${st.running ? 'Pause' : 'Resume'}">${st.running ? '<span data-icon="pause" data-size="15"></span>' : '<span data-icon="play" data-size="15"></span>'}</button>
        <button class="icon-btn" data-tf title="Finish & log time"><span data-icon="check" data-size="15"></span></button>
        <button class="icon-btn" data-tx title="Discard"><span data-icon="x" data-size="15"></span></button>
      </div>`;
    if (global.Icon) global.Icon.hydrate(root);
    root.querySelector('[data-tt]').addEventListener('click', () => Timer.toggle());
    root.querySelector('[data-tf]').addEventListener('click', () => {
      const res = Timer.finish();
      if (res && res.committed) UI.toast('success', 'Time logged \u23F1', `${Utils.fmtDuration(res.minutes)} added to \u201C${res.title}\u201D.`);
      else if (res) UI.toast('info', 'Timer finished', 'The task no longer exists \u2014 time was discarded.');
    });
    root.querySelector('[data-tx]').addEventListener('click', () => Timer.cancel());
  }

  /* ---------- Storage health: banners + save indicator ---------- */
  let storageProbe = null;

  function updateSaveStatus() {
    const el = document.getElementById('saveStatus');
    if (!el) return;
    if (storageProbe && !storageProbe.ok) {
      el.textContent = 'Not saving';
      el.style.color = 'var(--red)';
      return;
    }
    const ls = Storage.lastSave();
    el.style.color = '';
    if (ls.ok === false) { el.textContent = 'Save failed'; return; }
    if (ls.at) {
      const d = new Date(ls.at);
      el.textContent = 'Saved ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    } else {
      el.textContent = '';
    }
  }

  function showStorageBanners() {
    storageProbe = Storage.probe();
    const main = document.querySelector('.main');
    if (!main) return;
    const old = document.getElementById('storageBanner');
    if (old) old.remove();
    let html = '';
    if (!storageProbe.ok) {
      html = `<strong><span data-icon="triangle-alert" data-size="13"></span> Your browser is blocking saving.</strong> Nothing you add will be kept. Fix: don't use a Private/Incognito window, and allow cookies & site data for this website (Safari: Settings, or Chrome: the lock icon in the address bar).`;
    } else if (global.location && global.location.protocol === 'file:') {
      let dismissed = false;
      try { dismissed = global.sessionStorage.getItem('momentum.fileBannerDismissed') === '1'; } catch (e) { dismissed = false; }
      if (!dismissed) {
        html = `<strong><span data-icon="info" data-size="13"></span> You're using a downloaded copy.</strong> Data saved here stays in this folder only and won't appear anywhere else. For one planner that's always up to date, use the live link instead: <strong>https://quantum-shadow911.github.io/Momentum-Planner/</strong>`;
      }
    }
    if (!html) { updateSaveStatus(); return; }
    const banner = document.createElement('div');
    banner.id = 'storageBanner';
    banner.className = 'storage-banner' + (storageProbe.ok ? ' storage-banner-info' : '');
    banner.innerHTML = `<span>${html}</span>`;
    if (global.Icon) global.Icon.hydrate(banner);
    const close = document.createElement('button');
    close.className = 'icon-btn';
    close.setAttribute('aria-label', 'Dismiss');
    close.innerHTML = global.Icon ? global.Icon.svg('x', 14) : '';
    close.addEventListener('click', () => {
      try { global.sessionStorage.setItem('momentum.fileBannerDismissed', '1'); } catch (e) { /* ignore */ }
      banner.remove();
    });
    banner.appendChild(close);
    main.insertBefore(banner, main.firstChild);
    updateSaveStatus();
  }

  const AVATAR_CHOICES = ['🙂', '🧪', '🎻', '➗', '📖', '✏️', '🌍', '🏃', '⭐', '🚀', '🐱', '🎨'];

  function renderProfileChip(profile) {
    const chip = document.getElementById('profileChip');
    if (!chip || !profile) return;
    chip.style.display = '';
    chip.innerHTML = `<span class="profile-avatar">${H(profile.icon)}</span><span class="profile-name">${H(profile.name)}</span>`;
  }

  function showLogin() {
    const appEl = document.getElementById('app');
    if (appEl) appEl.style.display = 'none';
    let root = document.getElementById('loginRoot');
    if (!root) { root = document.createElement('div'); root.id = 'loginRoot'; document.body.appendChild(root); }

    function finishLogin(profile) {
      if (!profile) { renderSignIn(); return; }
      if (!profile.username || !profile.email) { askAccountDetails(profile); return; }
      root.remove();
      startApp(profile.id);
    }

    function askAccountDetails(profile) {
      renderShell(`
        <div class="login-form-title">Finish setting up your account</div>
        <div class="login-sub-left">Choose a username and enter your email for <strong>${H(profile.name)}</strong>.</div>
        <div class="field"><label>Username *</label><input class="input" id="suUser" maxlength="20" placeholder="e.g. alex" value="${H(profile.username || '')}"></div>
        <div class="field"><label>Email (optional &mdash; only for password recovery)</label><input class="input" id="suEmail" maxlength="120" placeholder="you@example.com" value="${H(profile.email || '')}"></div>
        <div class="form-error" id="loginErr"></div>
        <button class="btn btn-primary btn-block" id="suGo">Save & continue</button>`);
      root.querySelector('#suGo').addEventListener('click', () => {
        const res = Auth.completeProfile(profile.id, root.querySelector('#suUser').value, root.querySelector('#suEmail').value);
        if (res.error) { root.querySelector('#loginErr').textContent = res.error; return; }
        root.remove();
        startApp(profile.id);
      });
      root.querySelector('#suUser').focus();
    }

    function renderShell(formHtml) {
      const legacy = Auth.hasLegacy();
      root.innerHTML = `
        <div class="login-wrap">
          <div class="login-card">
            <div class="login-brand"><span class="brand-mark" data-mark data-size="34" aria-hidden="true"></span><span class="brand-name">Momentum</span></div>
            ${!Storage.probe().ok ? '<div class="form-error" style="margin-bottom:12px"><span data-icon="triangle-alert" data-size="13"></span>Your browser is blocking saving — accounts you create won\u2019t be kept. Don\u2019t use a Private/Incognito window, and allow cookies & site data for this site.</div>' : ''}
            <div id="loginForm">${formHtml}</div>
            <div class="login-note">Accounts are stored only in this browser — there\u2019s no server, and each person gets their own separate planner. This is a lock, not bank-grade security.${legacy ? '<br><strong>Your existing planner data will be moved into the first account you create.</strong>' : ''}</div>
          </div>
        </div>`;
    if (global.Icon) global.Icon.hydrate(root);
      const cancel = root.querySelector('#loginCancel');
      if (cancel) cancel.addEventListener('click', renderSignIn);
    }

    function maskEmail(email) {
      const e = String(email || '');
      if (!e || !e.includes('@')) return '';
      const at = e.indexOf('@');
      const local = e.slice(0, at);
      const shown = local.slice(0, Math.min(2, local.length));
      return shown + '\u2022\u2022\u2022@' + e.slice(at + 1);
    }

    function renderSignIn() {
      const accounts = Auth.profiles();
      const last = Auth.lastLogin();
      const chips = accounts.map(p => {
        const meta = '@' + (p.username || '') + (p.email ? ' \u00b7 ' + maskEmail(p.email) : '');
        return `<button type="button" class="link-btn acct-chip" data-user="${H(p.username || p.email || '')}" title="Use this account">${H(p.icon || '\ud83d\ude42')} <strong>${H(p.name)}</strong> <span class="muted small">${H(meta)}</span></button>`;
      }).join('');
      renderShell(`
        <div class="login-form-title">Sign in</div>
        ${accounts.length
          ? `<div class="muted small" style="margin-bottom:6px">Accounts on this device \u2014 tap yours:</div><div class="acct-chips">${chips}</div>`
          : `<div class="login-empty-note">No accounts exist in this browser yet. If you made one before, it lives in a different browser, the desktop app, or a Private window \u2014 accounts don\u2019t transfer. <button type="button" class="link-btn" id="emptySignUp">Create an account here</button></div>`}
        <div class="field"><label>Username or email</label><input class="input" id="liUser" maxlength="120" placeholder="e.g. alex or you@example.com" autocomplete="username" value="${H(last)}"></div>
        <div class="field"><label>Password</label><input class="input" type="password" id="liPw" autocomplete="current-password"></div>
        <div class="form-error" id="loginErr"></div>
        <button class="btn btn-primary btn-block" id="liGo">Sign in</button>
        <div class="login-alt">New here, or using a new device or app? <button class="link-btn" id="toSignUp">Create an account</button></div>
        <div class="login-alt"><button class="link-btn" id="toRecovery">Forgot password?</button></div>`);
      root.querySelectorAll('.acct-chip').forEach(chip => {
        chip.addEventListener('click', () => {
          root.querySelector('#liUser').value = chip.getAttribute('data-user') || '';
          root.querySelector('#liPw').focus();
        });
      });
      const go = async () => {
        const id = root.querySelector('#liUser').value;
        const pw = root.querySelector('#liPw').value;
        if (!id.trim()) { root.querySelector('#loginErr').textContent = 'Enter your username or email.'; return; }
        if (await Auth.login(id, pw)) { finishLogin(Auth.sessionProfile()); return; }
        if (!Auth.profiles().length) {
          root.querySelector('#loginErr').textContent = 'No account exists in this browser yet \u2014 use \u201cCreate an account\u201d below. If you signed in before, it was in a different browser or app; accounts don\u2019t transfer.';
          return;
        }
        const known = Auth.findAccount(id);
        root.querySelector('#loginErr').textContent = known
          ? 'Wrong password for ' + (known.name || 'this account') + ' \u2014 try again, or use \u201cForgot password?\u201d below. Passwords are never stored readable, so they can only be reset, not shown.'
          : 'No account with that username or email on this device \u2014 check the list above, or create an account. Accounts don\u2019t transfer between browsers or devices.';
      };
      root.querySelector('#liGo').addEventListener('click', go);
      root.querySelector('#liPw').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
      root.querySelector('#liUser').addEventListener('keydown', e => { if (e.key === 'Enter') root.querySelector('#liPw').focus(); });
      const typedId = () => {
        const v = (root.querySelector('#liUser').value || '').trim();
        return v.includes('@') ? { email: v } : (v ? { username: v } : null);
      };
      const emptyBtn = root.querySelector('#emptySignUp');
      if (emptyBtn) emptyBtn.addEventListener('click', () => renderSignUp(typedId()));
      root.querySelector('#toSignUp').addEventListener('click', () => renderSignUp(typedId()));
      root.querySelector('#toRecovery').addEventListener('click', renderRecovery);
      if (last) root.querySelector('#liPw').focus(); else root.querySelector('#liUser').focus();
    }

    function renderRecovery() {
      renderShell(`
        <div class="login-form-title">Reset your password</div>
        <div class="field"><label>Username or email</label><input class="input" id="rcId" placeholder="e.g. alex or you@example.com" autocomplete="username"></div>
        <div class="form-error" id="rcErr"></div>
        <button class="btn btn-primary btn-block" id="rcGo">Continue</button>
        <div class="login-alt">Remembered it? <button class="link-btn" id="toSignIn">Back to sign in</button></div>`);
      root.querySelector('#toSignIn').addEventListener('click', renderSignIn);
      root.querySelector('#rcGo').addEventListener('click', () => {
        const err = root.querySelector('#rcErr');
        const info = Auth.recoveryInfo(root.querySelector('#rcId').value);
        if (!info.found) { err.textContent = 'No account found with that username or email.'; return; }
        if (!info.hasPassword) { err.textContent = 'This account has no password — just go back and sign in.'; return; }
        renderRecoveryStep2(info);
      });
      root.querySelector('#rcId').focus();
    }

    function renderRecoveryStep2(info) {
      const byQuestion = info.hasQuestion;
      renderShell(`
        <div class="login-form-title">Reset your password</div>
        <div class="login-sub-left">For <strong>${H(info.username || info.email)}</strong>:</div>
        ${byQuestion
          ? `<div class="field"><label>${H(info.question)}</label><input class="input" id="rcAns" placeholder="Your answer"></div>`
          : `<div class="field"><label>Type the email on this account to confirm it is yours</label><input class="input" id="rcEmail" type="email" placeholder="you@example.com"></div>
             <p class="muted small" style="margin-top:0">This account has no recovery question yet. After signing in you can add one in Settings — it makes this easier next time.</p>`}
        <div class="field"><label>New password</label><input class="input" type="password" id="rcNew" autocomplete="new-password"></div>
        <div class="field"><label>Repeat new password</label><input class="input" type="password" id="rcNew2" autocomplete="new-password"></div>
        <div class="form-error" id="rcErr"></div>
        <button class="btn btn-primary btn-block" id="rcReset">Reset password & sign in</button>
        <div class="login-alt"><button class="link-btn" id="toSignIn">Back to sign in</button></div>`);
      root.querySelector('#toSignIn').addEventListener('click', renderSignIn);
      root.querySelector('#rcReset').addEventListener('click', async () => {
        const err = root.querySelector('#rcErr');
        const newPw = root.querySelector('#rcNew').value;
        if (newPw !== root.querySelector('#rcNew2').value) { err.textContent = 'The two new passwords don’t match.'; return; }
        const answer = byQuestion ? root.querySelector('#rcAns').value : '';
        const emailConfirm = byQuestion ? '' : (root.querySelector('#rcEmail') ? root.querySelector('#rcEmail').value : '');
        const res = await Auth.resetPassword(info.id, answer, newPw, emailConfirm);
        if (res.error) { err.textContent = res.error; return; }
        await Auth.login(res.username, newPw);
        finishLogin(Auth.sessionProfile());
      });
      (root.querySelector(byQuestion ? '#rcAns' : (root.querySelector('#rcEmail') ? '#rcEmail' : '#rcNew')) || root.querySelector('#rcNew')).focus();
    }

    function renderSignUp(preset) {
      preset = preset || {};
      const presetUser = String(preset.username || '').slice(0, 20);
      const presetEmail = String(preset.email || '');
      renderShell(`
        <div class="login-form-title">Create your account</div>
        ${presetUser || presetEmail ? `<div class="muted small" style="margin-bottom:6px">We filled in what you typed on the sign-in screen \u2014 check it and finish the rest.</div>` : ''}
        <div class="field"><label>Your name *</label><input class="input" id="suName" maxlength="40" placeholder="e.g. Alex"></div>
        <div class="field-row">
          <div class="field"><label>Username *</label><input class="input" id="suUser" maxlength="20" placeholder="e.g. alex" autocomplete="username" value="${H(presetUser)}"></div>
          <div class="field"><label>Avatar</label><select class="select" id="suIcon">${AVATAR_CHOICES.map(i => `<option ${i === AVATAR_CHOICES[0] ? 'selected' : ''}>${i}</option>`).join('')}</select></div>
        </div>
        <div class="field"><label>Email (optional &mdash; only for password recovery)</label><input class="input" id="suEmail" maxlength="120" placeholder="you@example.com" autocomplete="email" value="${H(presetEmail)}"></div>
        <div class="field-row">
          <div class="field"><label>Password *</label><input class="input" type="password" id="suPw" placeholder="At least 4 characters" autocomplete="new-password"></div>
          <div class="field"><label>Repeat password *</label><input class="input" type="password" id="suPw2" autocomplete="new-password"></div>
        </div>
        <div class="field-row">
          <div class="field"><label>Recovery question (for Forgot password)</label>
            <select class="select" id="suRecQ">
              <option value="What is your pet's name?">What is your pet's name?</option>
              <option value="What is your favorite food?">What is your favorite food?</option>
              <option value="What city were you born in?">What city were you born in?</option>
              <option value="What was your first school?">What was your first school?</option>
              <option value="What is your best friend's name?">What is your best friend's name?</option>
              <option value="__custom">Write my own question...</option>
            </select></div>
          <div class="field"><label>Answer</label><input class="input" id="suRecA" maxlength="80" placeholder="e.g. Rex"></div>
        </div>
        <div class="field" id="suRecQCustomWrap" style="display:none"><label>Your question</label><input class="input" id="suRecQCustom" maxlength="120" placeholder="e.g. What is my locker number?"></div>
        <div class="form-error" id="loginErr"></div>
        <button class="btn btn-primary btn-block" id="suGo">Create account</button>
        <div class="login-alt">Already have an account? <button class="link-btn" id="toSignIn">Sign in</button></div>`);
      root.querySelector('#toSignIn').addEventListener('click', renderSignIn);
      root.querySelector('#suRecQ').addEventListener('change', e => {
        root.querySelector('#suRecQCustomWrap').style.display = e.target.value === '__custom' ? 'block' : 'none';
      });
      root.querySelector('#suGo').addEventListener('click', async () => {
        const err = root.querySelector('#loginErr');
        const pw = root.querySelector('#suPw').value;
        if (pw !== root.querySelector('#suPw2').value) { err.textContent = 'The two passwords don\u2019t match.'; return; }
        const res = await Auth.createProfile({
          name: root.querySelector('#suName').value,
          username: root.querySelector('#suUser').value,
          email: root.querySelector('#suEmail').value,
          icon: root.querySelector('#suIcon').value,
          password: pw,
          recoveryQ: root.querySelector('#suRecQ').value === '__custom' ? root.querySelector('#suRecQCustom').value : root.querySelector('#suRecQ').value,
          recoveryA: root.querySelector('#suRecA').value
        });
        if (res.error) { err.textContent = res.error; return; }
        if (Auth.profiles().length === 1 && Auth.hasLegacy()) Auth.migrateLegacy(res.profile.id);
        await Auth.login(res.profile.username, pw);
        finishLogin(res.profile);
      });
      root.querySelector('#suName').focus();
    }

    renderSignIn();
  }

  const App = { boot, startApp, go, setTheme, applyTheme, effectiveTheme, version: APP_VERSION, openTask: id => UI.openTaskViewer(id), loadSampleData, openSearch, storageWarning: () => storageProbe };

  global.App = App;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
