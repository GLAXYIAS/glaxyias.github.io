/* Site-wide switches picked on the Settings page.
 * Loaded early on the homepage and on the Settings page, so it can apply
 * things before the first paint:
 *   - the tab cloak on the site's own tab (glaxyias.github.io)
 *   - compact game cards / hidden covers / stronger text contrast
 *   - the corner panic button
 * Settings/standalone-settings.js writes the values; this file only reads
 * and applies them. No colour lives here - the CSS file paints the page.
 */
(function () {
  'use strict';

  var KEYS = {
    compact: 'nx_compact_cards',
    hideCovers: 'nx_hide_covers',
    contrast: 'nx_high_contrast',
    newTab: 'nx_open_new_tab',
    cloakBase: 'nx_cloak_base_tab',
    panicButton: 'nx_panic_button'
  };

  /* The switch that is on unless the saved value says "false". */
  var DEFAULTS = {
    compact: false,
    hideCovers: false,
    contrast: false,
    newTab: false,
    cloakBase: true,
    panicButton: false
  };

  var SITE_ICON = 'https://glaxyias.github.io/imgs/Screenshot%202026-01-27%208.17.07%20PM.png';

  /* Same school sites as the Settings list, with the tab name each real
     site uses. [tab title, domain for the picture] */
  var CLOAK_SITES = {
    'Google Classroom': ['Home', 'classroom.google.com'],
    'Google Drive': ['My Drive - Google Drive', 'drive.google.com'],
    'Gmail': ['Inbox (12) - Google Mail', 'mail.google.com'],
    'Canvas': ['Dashboard', 'instructure.com'],
    'Canva': ['Home - Canva', 'canva.com'],
    'Microsoft 365': ['Search | M365 Copilot', 'microsoft365.com'],
    'NoRedInk': ['Student Home | NoRedInk', 'noredink.com'],
    'Neptune Navigate': ['Universal - Portal', 'neptunenavigate.com'],
    'Pear Assessment': ['Assignments - Pear Assessment', 'peardeck.com'],
    'Membean': ['Dashboard', 'membean.com'],
    'i-Ready Reading': ['Reading Home Page, i-Ready', 'i-ready.com'],
    'i-Ready Math': ['Math Home Page, i-Ready', 'i-ready.com'],
    'DeltaMath': ['DeltaMath Student Application', 'deltamath.com'],
    'ExploreLearning Gizmos': ['ExploreLearning Gizmos', 'explorelearning.com'],
    'Progress Learning': ['Assignments | Progress Learning', 'progresslearning.com'],
    'Student Support Time': ['Thrive - Dashboard', 'studentsupporttime.com'],
    'Kahoot': ['Kahoot!', 'kahoot.it'],
    'Nearpod': ['Nearpod', 'nearpod.com']
  };

  var originalTitle = document.title || 'Null X';
  var originalIcons = null;
  var cloaked = false;
  var panicReady = false;

  function read(key, fallback) {
    try {
      var value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (e) {
      return fallback;
    }
  }

  function write(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }

  function getBool(name) {
    var fallback = DEFAULTS[name] ? 'true' : 'false';
    return read(KEYS[name], fallback) !== 'false';
  }

  function setBool(name, value) {
    if (!Object.prototype.hasOwnProperty.call(KEYS, name)) return;
    write(KEYS[name], value ? 'true' : 'false');
    apply();
  }

  function iconFor(domain) {
    return 'https://www.google.com/s2/favicons?sz=64&domain=' + encodeURIComponent(domain);
  }

  /* Work out the tab name and picture for a saved cloak. A game cloak
     ("game:<id>") needs the game list, which only the homepage has; there we
     ask main.js. On the Settings page the name and picture were saved next
     to the choice, so they are used instead. */
  function resolveCloak(value) {
    var saved = String(value || '');
    if (!saved || saved === 'none') return null;

    if (saved.indexOf('game:') === 0) {
      try {
        if (window.NXTabCloak && typeof window.NXTabCloak.resolve === 'function') {
          var info = window.NXTabCloak.resolve(saved);
          if (info && info.title) return info;
        }
      } catch (e) {}
      var title = read('savedCloakTitle', '');
      if (!title) return null;
      return { title: title, image: read('savedCloakImage', '') || SITE_ICON };
    }

    var site = CLOAK_SITES[saved];
    if (site) return { title: site[0], image: iconFor(site[1]) };
    return null;
  }

  function rememberIcons() {
    if (originalIcons !== null) return;
    var nodes = document.querySelectorAll('link[rel~="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]');
    originalIcons = [];
    for (var i = 0; i < nodes.length; i++) originalIcons.push(nodes[i].outerHTML);
  }

  function setIcon(href) {
    if (!href) return;
    rememberIcons();
    var old = document.querySelectorAll('link[rel~="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]');
    for (var i = old.length - 1; i >= 0; i--) {
      if (old[i].parentNode) old[i].parentNode.removeChild(old[i]);
    }
    var link = document.createElement('link');
    link.rel = 'icon';
    link.href = href;
    link.setAttribute('data-nx-cloak-icon', '1');
    (document.head || document.documentElement).appendChild(link);
  }

  function restoreIcons() {
    var old = document.querySelectorAll('link[data-nx-cloak-icon]');
    for (var i = old.length - 1; i >= 0; i--) {
      if (old[i].parentNode) old[i].parentNode.removeChild(old[i]);
    }
    if (!originalIcons || !originalIcons.length) return;
    var box = document.createElement('div');
    box.innerHTML = originalIcons.join('');
    var head = document.head || document.documentElement;
    while (box.firstChild) head.appendChild(box.firstChild);
  }

  /* Put the saved cloak on this tab. Does nothing when the switch is off or
     when the choice is "None". */
  function applyCloak() {
    var on = getBool('cloakBase');
    var info = on ? resolveCloak(read('savedCloak', '')) : null;

    if (info) {
      if (document.title !== info.title) document.title = info.title;
      setIcon(info.image);
      cloaked = true;
      return true;
    }

    if (cloaked) {
      document.title = originalTitle;
      restoreIcons();
      cloaked = false;
    }
    return false;
  }

  function applyDisplay() {
    var root = document.documentElement;
    root.classList.toggle('nx-compact-cards', getBool('compact'));
    root.classList.toggle('nx-hide-covers', getBool('hideCovers'));
    root.classList.toggle('nx-high-contrast', getBool('contrast'));
  }

  function ensurePanicButton() {
    if (panicReady || !document.body) return;
    panicReady = true;
    if (document.getElementById('nx-panic-btn')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'nx-panic-btn';
    btn.title = 'Panic: open your safe page now';
    btn.setAttribute('aria-label', 'Panic: open your safe page now');
    btn.innerHTML = '<span aria-hidden="true">!</span><span>Panic</span>';
    btn.addEventListener('click', function () {
      var url = read('panicUrl', 'https://classroom.google.com');
      try { window.location.replace(url); } catch (e) { window.location.href = url; }
    });
    document.body.appendChild(btn);
  }

  function applyPanicButton() {
    ensurePanicButton();
    document.documentElement.classList.toggle('nx-panic-on', getBool('panicButton'));
  }

  function apply() {
    applyDisplay();
    applyCloak();
    applyPanicButton();
  }

  window.NXSitePrefs = {
    keys: KEYS,
    defaults: DEFAULTS,
    get: getBool,
    set: setBool,
    apply: apply,
    refreshCloak: applyCloak
  };

  /* Apply at once: the class names and the tab cloak should be in place
     before the page is painted. */
  applyDisplay();
  applyCloak();

  function later() {
    apply();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', later);
  } else {
    later();
  }
  window.addEventListener('load', later);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) applyCloak();
  });
  window.addEventListener('storage', function (event) {
    if (!event || !event.key) return;
    if (event.key === 'savedCloak' || event.key === 'savedCloakTitle' || event.key === 'savedCloakImage') applyCloak();
    else apply();
  });
  window.addEventListener('nx-site-prefs-change', apply);
})();
