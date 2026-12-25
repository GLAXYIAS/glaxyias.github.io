/* appearance/page-theme.js - paints a page from the background picked on the dashboard.
 *
 * The homepage saves its background in `nxup_theme` and its tweaks in
 * `nx_custom`. Pages that do not load theme-engine.js (chat, profile, terms) read
 * those keys here and map the palette onto their own colour names.
 *
 * Chat has its own switch (Settings -> Chat page):
 *   nx_link_pages = '1' -> chat copies the homepage background (default)
 *   nx_link_pages = '0' -> chat uses its own choice from `nx_chat_theme`
 */
(function () {
  'use strict';

  var isChat = location.pathname.indexOf('/study-groups/') !== -1;

  /* key: page bg, panel bg, accent, border, text, muted */
  var PALETTES = {
    purple:    '#000000,#000000,#e07a00,#e07a00,#f0922a,#b86a12',
    cyan:      '#04121c,#062033,#00c2ff,#114a63,#e0f6ff,#93c9dd',
    crimson:   '#1a0410,#26061a,#ff2d55,#6b1730,#ffe6ec,#d19aa9',
    emerald:   '#04170f,#06241a,#00d97e,#12603f,#e2fff2,#93ccb0',
    gold:      '#161103,#221a05,#f5b301,#6b530f,#fff6dc,#d3bd85',
    mono:      '#0b0b0f,#14141a,#c9c9d4,#33333d,#f2f2f6,#a0a0ad',
    midnight:  '#000000,#0a0a0a,#444444,#333333,#ffffff,#aaaaaa',
    vampire:   '#0d0202,#160505,#ff0000,#5a1010,#ffffff,#aa8888',
    ocean:     '#020b14,#051425,#0088ff,#123a5c,#e6f3ff,#739ec6',
    forest:    '#030c05,#08170b,#00cc44,#124a26,#ebf7ed,#7da683',
    cyberpunk: '#1c0024,#001219,#fcee0a,#00f0ff,#00f0ff,#fcee0a',
    toxic:     '#0f1402,#192104,#a3ff00,#334d00,#f0ffdb,#8b9973',
    solar:     '#140700,#240d02,#ff5500,#5c2000,#fff0e6,#c49980',
    ice:       '#0f191c,#17272c,#00f3ff,#1e5f66,#e6fdff,#8ca3a6',
    arcade:    '#120421,#21022b,#ff007f,#390099,#00ffff,#9e0059',
    bubblegum: '#261c21,#3d2b34,#ffb7b2,#ffc6ff,#fff0f5,#b5839c',
    desert:    '#14120c,#211e14,#d4af37,#4a422d,#f5f2eb,#8f866e',
    royal:     '#0f0314,#1b0a24,#ffd700,#4d4100,#ffffff,#b386cc',
    ghost:     '#11161a,#1d242a,#708090,#2a3138,#f0f4f8,#546573',
    espresso:  '#0f0b08,#1c140f,#875c36,#3b2a1e,#fcf8f5,#9c8473',
    copper:    '#140d0a,#241610,#b87333,#4d2f23,#faebd7,#947161',
    eclipse:   '#050508,#101017,#800020,#33141c,#f5e6e8,#7a6366',
    cotton:    '#121a24,#1b2836,#84dcc6,#ffa6c9,#ffffff,#a5b3c2',
    moonlight: '#080a0f,#101420,#7b92b5,#2a3445,#f0f4fa,#616f85',
    amber:     '#120d06,#1f160b,#ffbf00,#402d14,#fff7e6,#948269',
    rgb:       '#030303,#0f0f0f,#ff0000,#222222,#ffffff,#777777',
    matrix:    '#000000,#050a05,#00ff00,#003300,#00ff00,#004400',
    neon:      '#020005,#090314,#00ffef,#00ffef,#ffffff,#625073',
    cosmic:    '#05010a,#0b0414,#7f00ff,#34115c,#e6d7ff,#8c6fa8',
    magma:     '#1a0a00,#260f02,#ff3b00,#5c1a00,#ffe6d9,#b38a7a',
    glacial:   '#0a1116,#122028,#7fe9ff,#1f4d5c,#e9fcff,#9bb3b8',
    titanium:  '#0c0c0e,#161618,#c0c0c0,#3a3a3a,#f5f5f5,#8c8c8c',
    aurora:    '#050a12,#0c1520,#00ffa6,#0d4d3d,#eafff7,#7fb3a3',
    starforge: '#0a0014,#140024,#ff00c8,#4d1145,#f7e6ff,#a66fb3',
    lab:       '#0d0f12,#181b20,#c8e6ff,#39434d,#f5faff,#9aa6b3',
    dragon:    '#0b0f08,#141c10,#cc0000,#4d1a1a,#f7e6e6,#a67a7a',
    storm:     '#0a0d12,#141820,#7fb2ff,#2a3d5c,#eaf1ff,#8c9bb3',
    chrome:    '#0c0c0c,#1a1a1a,#d9d9d9,#3d3d3d,#f2f2f2,#a6a6a6',
    surge:     '#02040a,#060b14,#00aaff,#0d334d,#e6f7ff,#7fa3c2',
    void:      '#050007,#0a0010,#5500ff,#2b0d5c,#f0e6ff,#8c6fa8',
    aether:    '#0a0f12,#101820,#66ffe0,#1f4d47,#eafff7,#9bb3b8',
    inferno:   '#140600,#240a02,#ff3300,#5c1a00,#ffe6d9,#b38a7a',
    cryo:      '#0b1418,#132228,#00eaff,#0d4d5c,#e6fdff,#8ca3a6',
    techno:    '#040d08,#0a1a11,#00ff88,#0d4d2a,#e6fff5,#7fb3a3',
    sakura:    '#140a10,#1f1018,#ff6fa5,#5c2340,#ffe9f2,#c99aae',
    mint:      '#06140f,#0a1f18,#3ee6a1,#14523c,#e6fff5,#8fc9b3',
    lavender:  '#0d0a18,#171226,#b18cff,#3a2a63,#f0eaff,#a99cc9',
    sunset:    '#150a14,#22101f,#ff7a3d,#5c2440,#ffe9dd,#c79a92',
    abyss:     '#020814,#04101f,#2f7dff,#123a6b,#e6f0ff,#8fa8c9',
    rust:      '#120b07,#1d120b,#d2691e,#4d2a12,#ffece0,#b08a72',
    lime:      '#0a0f02,#121a04,#b6ff00,#3a4d00,#f4ffe0,#9aa87a',
    rosegold:  '#120a0c,#1e1013,#e0a17a,#5c352c,#fff0e8,#c09a8c',
    cobalt:    '#040a14,#081426,#0047ff,#0d2a5c,#e6efff,#8ea6c9',
    peach:     '#140d0a,#201510,#ffb07c,#5c3424,#fff1e8,#c9a392',
    jade:      '#04120e,#071d17,#00c48c,#0d4d3c,#e6fff7,#8fc9b8',
    onyx:      '#000000,#0b0b0b,#ffffff,#3a3a3a,#ffffff,#9a9a9a'
  };

  var CHAT_VARS = [
    '--accent', '--accent-soft', '--accent-border', '--bg-dark',
    '--bg-panel', '--bg-panel-soft', '--border-soft', '--text-muted'
  ];
  var FONTS = {
    sans: 'system-ui, -apple-system, "Segoe UI", Arial, sans-serif',
    mono: 'ui-monospace, "Courier New", monospace',
    rounded: '"Trebuchet MS", "Segoe UI", system-ui, sans-serif'
  };

  /* Two pages paint some surfaces by hand or with Tailwind colour classes
     instead of the shared names. These rules are the only extra paint they
     need; everything else already reads the variables set in applyPage(). */
  var PAGE_SKINS = {
    '/student-handbook/': [
      'body{background:var(--bg)!important;color:var(--text)!important;}',
      '.hero-card{background:linear-gradient(180deg,color-mix(in srgb,var(--panel) 92%,transparent),var(--bg))!important;border-color:var(--border)!important;}',
      '.hero-card::before{background:radial-gradient(600px circle at var(--mouse-x,50%) var(--mouse-y,50%),color-mix(in srgb,var(--accent) 18%,transparent),transparent 40%)!important;}',
      '.hero-title-text{background:linear-gradient(135deg,var(--text) 0%,var(--accent) 45%,var(--accent-2,var(--accent)) 80%,var(--text) 100%)!important;-webkit-background-clip:text!important;background-clip:text!important;}',
      '.hero-icon-wrapper{background:color-mix(in srgb,var(--accent) 15%,transparent)!important;box-shadow:0 0 20px color-mix(in srgb,var(--accent) 30%,transparent)!important;border-color:color-mix(in srgb,var(--accent) 40%,transparent)!important;}',
      '.search-input{background:color-mix(in srgb,var(--panel) 85%,transparent)!important;color:var(--text)!important;}',
      '.search-input:focus{background:color-mix(in srgb,var(--panel) 95%,transparent)!important;box-shadow:0 0 25px color-mix(in srgb,var(--accent) 30%,transparent)!important;}',
      '.toc-pill{background:color-mix(in srgb,var(--panel) 70%,transparent)!important;}',
      '.toc-pill:hover{background:color-mix(in srgb,var(--accent) 25%,transparent)!important;box-shadow:0 6px 16px color-mix(in srgb,var(--accent) 30%,transparent)!important;}',
      '.toc-pill.active{color:var(--bg)!important;background:var(--accent)!important;border-color:var(--accent)!important;box-shadow:0 0 18px color-mix(in srgb,var(--accent) 45%,transparent)!important;}',
      '.section-card:hover{border-color:color-mix(in srgb,var(--accent) 55%,transparent)!important;box-shadow:0 15px 35px rgba(0,0,0,.6),0 0 30px color-mix(in srgb,var(--accent) 20%,transparent)!important;}',
      '.copy-link-btn{background:color-mix(in srgb,var(--accent) 10%,transparent)!important;border-color:color-mix(in srgb,var(--accent) 25%,transparent)!important;color:var(--soft,var(--text))!important;}',
      '.copy-link-btn:hover{background:color-mix(in srgb,var(--accent) 25%,transparent)!important;}',
      '#progress-container{background:color-mix(in srgb,var(--bg) 60%,transparent)!important;}',
      '#progress-bar{background:linear-gradient(90deg,var(--accent),var(--accent-2,var(--accent)),var(--accent))!important;box-shadow:0 0 12px color-mix(in srgb,var(--accent) 60%,transparent)!important;}',
      '.quote-card-content{background:var(--card)!important;border-color:var(--border)!important;}',
      '#ack-banner{background:color-mix(in srgb,var(--panel) 95%,transparent)!important;border-color:var(--border)!important;}',
      '.ack-btn{background:var(--accent)!important;color:var(--bg)!important;}',
      '.ack-btn:hover{background:var(--accent-2,var(--accent))!important;}',
      '::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--accent) 30%,transparent)!important;border-color:color-mix(in srgb,var(--accent) 10%,transparent)!important;}',
      /* Tailwind colour classes used in the markup */
      'html body .text-amber-100,html body .text-amber-200,html body .text-amber-300,html body .text-amber-400,html body .text-amber-500,html body .text-amber-600,html body .text-amber-700,html body .text-yellow-300,html body .text-yellow-400,html body .text-yellow-500,html body .text-orange-300,html body .text-orange-400,html body .text-orange-500{color:var(--accent)!important;}',
      'html body .group:hover .group-hover\\:text-amber-300,html body .group:hover .group-hover\\:text-amber-400{color:var(--accent-hover)!important;}',
      'html body .border-amber-400,html body .border-amber-500,html body .border-orange-400,html body .border-orange-500,html body .border-orange-500\\/30{border-color:color-mix(in srgb,var(--accent) 35%,transparent)!important;}',
      'html body .bg-amber-400,html body .bg-amber-500,html body .bg-orange-400,html body .bg-orange-500{background-color:var(--accent)!important;}',
      'html body .bg-orange-900\\/10,html body .bg-orange-950\\/60{background-color:color-mix(in srgb,var(--accent) 12%,transparent)!important;}'
    ],
    '/portal/': [
      'body{background:linear-gradient(135deg,var(--bg-primary),var(--bg))!important;color:var(--text-primary)!important;}',
      '.login-container{background:linear-gradient(135deg,color-mix(in srgb,var(--panel) 96%,transparent),var(--panel))!important;}',
      '.auth-wrapper::before{background:radial-gradient(circle at 20% 20%,color-mix(in srgb,var(--accent-gold) 18%,transparent),transparent 60%)!important;}',
      'input:focus{background-color:color-mix(in srgb,var(--panel) 75%,transparent)!important;}',
      '#resetPwModal .rpw-box{background:linear-gradient(135deg,color-mix(in srgb,var(--panel) 98%,transparent),var(--panel))!important;}',
      '#resetPwModal .rpw-box input:focus{background:color-mix(in srgb,var(--panel) 75%,transparent)!important;}',
      '.submit-btn:hover{box-shadow:0 8px 30px color-mix(in srgb,var(--accent-gold) 40%,transparent)!important;}',
      '#resetPwModal .rpw-save:hover{box-shadow:0 6px 20px color-mix(in srgb,var(--accent-gold) 40%,transparent)!important;}'
    ]
  };

  function read(key, fallback) {
    try {
      var value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (e) {
      return fallback;
    }
  }

  function readJson(key, fallback) {
    try {
      var raw = JSON.parse(read(key, ''));
      return raw === null || raw === undefined ? fallback : raw;
    } catch (e) {
      return fallback;
    }
  }

  function rgbOf(hex) {
    var s = String(hex || '').trim();
    if (s.charAt(0) !== '#') return null;
    if (s.length === 4) s = '#' + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2) + s.charAt(3) + s.charAt(3);
    var m = /^#([0-9a-f]{6})$/i.exec(s);
    if (!m) return null;
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgba(hex, alpha) {
    var c = rgbOf(hex);
    if (!c) return hex;
    return 'rgba(' + c[0] + ', ' + c[1] + ', ' + c[2] + ', ' + alpha + ')';
  }

  function lift(hex, amount) {
    var c = rgbOf(hex);
    if (!c) return hex;
    var out = c.map(function (v) {
      return Math.max(0, Math.min(255, Math.round(v + (255 - v) * amount)));
    });
    return '#' + out.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
  }

  function paletteOf(key) {
    var row = PALETTES[key];
    if (!row) return null;
    var c = row.split(',');
    return { bg: c[0], sidebar: c[1], accent: c[2], border: c[3], text: c[4], muted: c[5] };
  }

  function homeKey() {
    var saved = readJson('nxup_theme', 'purple');
    if (typeof saved === 'string' && PALETTES[saved]) return saved;
    var site = read('selectedTheme', '');
    if (site === 'default') return 'purple';
    return PALETTES[site] ? site : 'purple';
  }

  function chatKey() {
    var own = read('nx_chat_theme', '');
    return PALETTES[own] ? own : '';
  }

  function linked() {
    return read('nx_link_pages', '1') !== '0';
  }

  function custom() {
    var c = readJson('nx_custom', {});
    return c && typeof c === 'object' ? c : {};
  }

  function setVars(vars) {
    [document.documentElement, document.body].forEach(function (el) {
      if (!el || !el.style) return;
      Object.keys(vars).forEach(function (name) {
        el.style.setProperty(name, vars[name], 'important');
      });
    });
  }

  function clearChat() {
    [document.documentElement, document.body].forEach(function (el) {
      if (!el || !el.style) return;
      CHAT_VARS.forEach(function (name) { el.style.removeProperty(name); });
      if (el === document.body) {
        el.style.removeProperty('background-color');
        el.style.removeProperty('font-family');
      }
    });
  }

  /* Chat: its own set of colour names. */
  function applyChat() {
    var on = linked();
    var key = on ? homeKey() : chatKey();
    var pal = key ? paletteOf(key) : null;
    document.documentElement.setAttribute('data-nx-link', on ? 'on' : 'off');

    if (!pal) {
      clearChat();
      return;
    }

    var opts = custom();
    var customAccent = /^#[0-9a-f]{6}$/i.test(String(opts.accent || '')) ? String(opts.accent) : '';
    var accent = customAccent || pal.accent;
    setVars({
      '--accent': accent,
      '--accent-soft': rgba(accent, 0.15),
      '--accent-border': rgba(accent, 0.22),
      '--bg-dark': pal.bg,
      '--bg-panel': pal.sidebar,
      '--bg-panel-soft': rgba(accent, 0.05),
      '--border-soft': rgba(pal.border, 0.16),
      '--text-muted': pal.muted
    });

    if (document.body) {
      document.body.style.setProperty('background-color', pal.bg, 'important');
      var family = on ? FONTS[String(opts.font || '')] : '';
      if (family) document.body.style.setProperty('font-family', family, 'important');
      else document.body.style.removeProperty('font-family');
    }
  }

  /* Every other page: hand the palette to the names its stylesheet uses. */
  function applyPage() {
    var pal = paletteOf(homeKey());
    if (!pal) return;
    var opts = custom();
    var customAccent = /^#[0-9a-f]{6}$/i.test(String(opts.accent || '')) ? String(opts.accent) : '';
    var accent = customAccent || pal.accent;
    var hover = lift(accent, 0.18);
    var text = pal.text;

    setVars({
      /* dashboard names */
      '--accent': accent,
      '--accent-color': accent,
      '--accent-2': hover,
      '--accent-hover': hover,
      '--accent-soft': rgba(accent, 0.15),
      '--accent-border': rgba(accent, 0.22),
      '--bg-dashboard': pal.bg,
      '--bg-sidebar': pal.sidebar,
      '--text-main': text,
      '--text-muted': pal.muted,
      '--border-color': rgba(pal.border, 0.4),
      /* profile names */
      '--nx-bg': pal.bg,
      '--nx-panel': pal.sidebar,
      '--nx-border': rgba(pal.border, 0.35),
      '--nx-accent': accent,
      '--nx-accent-2': hover,
      '--nx-text': text,
      '--nx-muted': pal.muted,
      /* terms page names */
      '--bg': pal.bg,
      '--panel': pal.sidebar,
      '--card': rgba(pal.sidebar, 0.88),
      '--border': rgba(pal.border, 0.3),
      '--border-glow': rgba(pal.border, 0.6),
      '--text': text,
      '--muted': pal.muted,
      '--soft': text,
      '--green': accent,
      /* login page names */
      '--bg-primary': pal.bg,
      '--bg-secondary': pal.sidebar,
      '--accent-gold': accent,
      '--accent-orange': hover,
      '--border-gold': rgba(pal.border, 0.7),
      '--text-primary': text,
      '--text-secondary': pal.muted
    });

    if (document.body) {
      document.body.style.setProperty('background-color', pal.bg, 'important');
      document.body.style.setProperty('color', text, 'important');
    }
    document.documentElement.setAttribute('data-nx-page-theme', homeKey());
    applySkin();
  }

  function applySkin() {
    var rules = null;
    Object.keys(PAGE_SKINS).forEach(function (prefix) {
      if (!rules && location.pathname.indexOf(prefix) === 0) rules = PAGE_SKINS[prefix];
    });
    var existing = document.getElementById('nx-page-skin');
    if (!rules) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    if (existing) return;
    var style = document.createElement('style');
    style.id = 'nx-page-skin';
    style.textContent = rules.join('');
    (document.head || document.documentElement).appendChild(style);
  }

  function apply() {
    if (isChat) applyChat();
    else applyPage();
  }

  function boot() {
    apply();
    /* Panels are built after this file runs on most pages; re-apply briefly so
       a late stylesheet or a re-render cannot leave the page half-themed. */
    setTimeout(apply, 500);
    setTimeout(apply, 1800);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.addEventListener('storage', function (event) {
    if (!event) return;
    if (event.key === 'nxup_theme' || event.key === 'nx_custom' ||
        event.key === 'nx_link_pages' || event.key === 'nx_chat_theme') {
      apply();
    }
  });

  window.nxSiteTheme = { apply: apply, linked: linked, palettes: PALETTES };
})();
