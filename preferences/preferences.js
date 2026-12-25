/* Standalone Settings page controller.
 * The homepage keeps its own settings modal in study-tools/study-app.js; this file only
 * handles the controls on preferences/preferences.html so that page works without
 * loading the entire game dashboard bundle.
 * Colours live in preferences/backgrounds.css - nothing here paints the page.
 */
(function () {
  'use strict';

  function byId(id) {
    return document.getElementById(id);
  }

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

  function currentAccent(fallback) {
    var value = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    return value || fallback || '#e07a00';
  }

  /* Left-side tabs. Each tab shows only the panel it is named for, so the
     page is not one long column of controls. */
  function initTabs() {
    var layout = document.querySelector('.nx-set-layout');
    if (!layout || layout.getAttribute('data-nx-tabs-ready') === '1') return;
    layout.setAttribute('data-nx-tabs-ready', '1');

    var tabs = layout.querySelectorAll('.nx-set-tab');
    var panels = layout.querySelectorAll('.nx-set-panel');
    if (!tabs.length || !panels.length) return;

    function show(name, focusTab) {
      var found = false;
      for (var i = 0; i < panels.length; i++) {
        if (panels[i].getAttribute('data-nx-panel') === name) found = true;
      }
      if (!found) name = 'appearance';

      for (var j = 0; j < tabs.length; j++) {
        var on = tabs[j].getAttribute('data-nx-tab') === name;
        tabs[j].classList.toggle('is-active', on);
        tabs[j].setAttribute('aria-selected', on ? 'true' : 'false');
        tabs[j].setAttribute('tabindex', on ? '0' : '-1');
        if (on && focusTab) { try { tabs[j].focus(); } catch (e) {} }
      }
      for (var k = 0; k < panels.length; k++) {
        panels[k].classList.toggle('is-active', panels[k].getAttribute('data-nx-panel') === name);
      }
      write('nx_settings_tab', name);
    }

    for (var t = 0; t < tabs.length; t++) {
      tabs[t].addEventListener('click', function () {
        show(this.getAttribute('data-nx-tab'), false);
      });
      tabs[t].addEventListener('keydown', function (event) {
        var key = event.key;
        if (key === 'Home' || key === 'End') {
          event.preventDefault();
          var edge = key === 'Home' ? 0 : tabs.length - 1;
          show(tabs[edge].getAttribute('data-nx-tab'), true);
          return;
        }
        var step = 0;
        if (key === 'ArrowDown' || key === 'ArrowRight') step = 1;
        else if (key === 'ArrowUp' || key === 'ArrowLeft') step = -1;
        else return;
        event.preventDefault();
        var at = Array.prototype.indexOf.call(tabs, this);
        var next = (at + step + tabs.length) % tabs.length;
        show(tabs[next].getAttribute('data-nx-tab'), true);
      });
    }

    show(read('nx_settings_tab', 'appearance'), false);
  }

  function initSplash() {
    var checkbox = byId('toggle-study-cloak');
    if (!checkbox) return;
    checkbox.checked = read('disableStudyCloak', 'false') === 'true';
    checkbox.addEventListener('change', function () {
      write('disableStudyCloak', checkbox.checked ? 'true' : 'false');
    });
  }

  function initIframe() {
    var checkbox = byId('toggle-use-iframe');
    if (!checkbox) return;
    checkbox.checked = read('nx_use_iframe_v2', 'false') === 'true';
    checkbox.addEventListener('change', function () {
      write('nx_use_iframe_v2', checkbox.checked ? 'true' : 'false');
    });
  }

  /* Settings -> Game Exit Warning. exit-check.js reads this key before
     it shows the browser's "Leave site?" pop-up on a game tab. */
  function initCloseWarning() {
    var checkbox = byId('toggle-close-warning');
    if (!checkbox) return;
    checkbox.checked = read('nx_close_warning', 'true') !== 'false';
    checkbox.addEventListener('change', function () {
      write('nx_close_warning', checkbox.checked ? 'true' : 'false');
    });
  }

  var NX_SETTINGS_ICON = '/pictures/study-hall-logo.png';

  function nxAbsolute(raw) {
    var value = String(raw || '').trim();
    if (!value) return '';
    var base = (window.location.origin || 'https://glaxyias.github.io') + '/';
    try { return new URL(value, base).href; } catch (e) { return ''; }
  }

  /* Read the game list from study-tools/study-app.js. The Settings modal already has
     _0xData in memory; the standalone page uses this parser instead. */
  function nxCatalogueFromText(text) {
    var marker = String(text || '').indexOf('let _0xData = [');
    if (marker === -1) return null;
    var start = text.indexOf('[', marker);
    if (start === -1) return null;
    var depth = 0;
    var quote = null;
    var escaped = false;
    var i = start;
    for (; i < text.length; i++) {
      var c = text.charAt(i);
      if (quote) {
        if (escaped) { escaped = false; continue; }
        if (c === '\\') { escaped = true; continue; }
        if (c === quote) quote = null;
        continue;
      }
      if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
      if (c === '[') depth++;
      else if (c === ']') { depth--; if (depth === 0) { i++; break; } }
    }
    try { return JSON.parse(text.slice(start, i)); } catch (e) { return null; }
  }

  function nxCollectGames(callback) {
    var live = null;
    try {
      if (Array.isArray(window.NX_ALL_GAMES)) live = window.NX_ALL_GAMES;
      else if (typeof _0xData !== 'undefined' && Array.isArray(_0xData)) live = _0xData;
    } catch (e) {}
    if (live && live.length) { callback(live); return; }
    fetch('/study-tools/study-app.js', { credentials: 'same-origin' })
      .then(function (res) {
        if (!res.ok) throw new Error('Game list request failed');
        return res.text();
      })
      .then(function (text) { callback(nxCatalogueFromText(text) || []); })
      .catch(function () { callback([]); });
  }

  function initCloak() {
    var select = byId('cloakSelector');
    if (!select) return;
    var group = byId('cloakGamesGroup');
    var note = byId('cloak-games-note');
    var previewImg = byId('cloak-preview-img');
    var previewName = byId('cloak-preview-name');
    var previewNote = byId('cloak-preview-note');
    var gamesById = {};
    var sitesGroup = byId('cloakSitesGroup');

    /* The school-site names come from study-tools/tab-titles.js. This picker, the
       preview and every tab read that one file, so they cannot disagree. */
    function fillSites() {
      var list = window.NXCloakList;
      if (!sitesGroup || !list || !list.picker) return;
      if (sitesGroup.getAttribute('data-nx-filled') === '1') return;
      sitesGroup.setAttribute('data-nx-filled', '1');
      var frag = document.createDocumentFragment();
      for (var i = 0; i < list.picker.length; i++) {
        var site = list.picker[i];
        var option = document.createElement('option');
        option.value = site.name;
        option.textContent = site.name;
        option.setAttribute('data-domain', site.domain);
        frag.appendChild(option);
      }
      sitesGroup.appendChild(frag);
    }

    /* An older saved choice may not be in the picker any more. Add it once so
       the select can still show it and keep it. */
    function ensureSavedOption(value) {
      if (!value || value === 'none' || value.indexOf('game:') === 0) return;
      var escaped = String(value).replace(/"/g, '\\"');
      if (select.querySelector('option[value="' + escaped + '"]')) return;
      var site = window.NXCloakList && window.NXCloakList.resolve(value);
      if (!site) return;
      var option = document.createElement('option');
      option.value = value;
      option.textContent = site.title;
      option.setAttribute('data-domain', site.domain);
      if (sitesGroup) sitesGroup.appendChild(option);
      else select.appendChild(option);
    }

    function selectedOption() {
      var value = select.value || 'none';
      for (var i = 0; i < select.options.length; i++) {
        if (select.options[i].value === value) return select.options[i];
      }
      return null;
    }

    function setPreview() {
      if (!previewImg || !previewName) return;
      var value = select.value || 'none';
      var name = 'None (Default)';
      var noteText = "A tab shows the item's own name and picture.";
      var image = NX_SETTINGS_ICON;

      if (value.indexOf('game:') === 0) {
        var game = gamesById[value.slice(5)];
        name = game ? game.title : read('savedCloakTitle', 'Selected item');
        image = game && game.image ? nxAbsolute(game.image) : (read('savedCloakImage', '') || NX_SETTINGS_ICON);
        noteText = "The tab will show this item's name and picture.";
      } else if (value !== 'none') {
        var option = selectedOption();
        name = option ? option.textContent : value;
        var domain = option ? option.getAttribute('data-domain') : '';
        image = domain
          ? 'https://www.google.com/s2/favicons?sz=64&domain=' + encodeURIComponent(domain)
          : NX_SETTINGS_ICON;
        noteText = 'The tab will show this name and picture.';
      }

      previewName.textContent = name;
      if (previewNote) previewNote.textContent = noteText;
      previewImg.style.visibility = 'visible';
      previewImg.onerror = function () {
        if (previewImg.src.indexOf('/pictures/') === -1) previewImg.src = NX_SETTINGS_ICON;
        else previewImg.style.visibility = 'hidden';
      };
      previewImg.src = image || NX_SETTINGS_ICON;
    }

    function fillGames(games) {
      if (!group) return;
      while (group.firstChild) group.removeChild(group.firstChild);
      if (!games || !games.length) {
        if (note) note.textContent = 'The library list could not load. You can still pick a school site.';
        return;
      }

      var seen = {};
      var clean = [];
      for (var i = 0; i < games.length; i++) {
        var game = games[i];
        if (!game || !game.id || !game.title || seen[game.id]) continue;
        seen[game.id] = true;
        clean.push(game);
        gamesById[game.id] = game;
      }
      clean.sort(function (a, b) { return String(a.title).localeCompare(String(b.title)); });

      var frag = document.createDocumentFragment();
      for (var j = 0; j < clean.length; j++) {
        var option = document.createElement('option');
        option.value = 'game:' + clean[j].id;
        option.textContent = clean[j].title;
        frag.appendChild(option);
      }
      group.appendChild(frag);
      if (note) note.textContent = clean.length + ' items. Pick one to use its name and picture for the tab.';

      var saved = read('savedCloak', '');
      if (saved) { ensureSavedOption(saved); select.value = saved; }
      setPreview();
    }

    fillSites();
    var saved = read('savedCloak', '');
    if (saved) { ensureSavedOption(saved); select.value = saved; }
    setPreview();

    select.addEventListener('change', function () {
      var value = select.value || 'none';
      if (value === 'none') {
        try {
          localStorage.removeItem('savedCloak');
          localStorage.removeItem('savedCloakTitle');
          localStorage.removeItem('savedCloakImage');
        } catch (e) {}
      } else {
        write('savedCloak', value);
        if (value.indexOf('game:') === 0) {
          var game = gamesById[value.slice(5)];
          if (game) {
            write('savedCloakTitle', String(game.title || ''));
            write('savedCloakImage', game.image ? nxAbsolute(game.image) : '');
          }
        } else {
          try {
            localStorage.removeItem('savedCloakTitle');
            localStorage.removeItem('savedCloakImage');
          } catch (e) {}
        }
      }
      setPreview();
      if (window.NXSitePrefs) window.NXSitePrefs.refreshCloak();
    });

    nxCollectGames(fillGames);
  }

  /* Site-wide switches from the Appearance, Games, Privacy and Safety tabs.
     study-tools/study-preferences.js is loaded on this page and on the homepage, so it
     applies each value at once here and on the next page load. */
  var SITE_PREF_SWITCHES = [
    ['toggle-compact-cards', 'compact'],
    ['toggle-hide-covers', 'hideCovers'],
    ['toggle-high-contrast', 'contrast'],
    ['toggle-cloak-base-tab', 'cloakBase'],
    ['toggle-panic-button', 'panicButton']
  ];

  function initSitePrefs() {
    var prefs = window.NXSitePrefs;
    if (!prefs) return;
    for (var i = 0; i < SITE_PREF_SWITCHES.length; i++) {
      (function (id, name) {
        var box = byId(id);
        if (!box) return;
        box.checked = prefs.get(name);
        box.addEventListener('change', function () {
          prefs.set(name, box.checked);
        });
      })(SITE_PREF_SWITCHES[i][0], SITE_PREF_SWITCHES[i][1]);
    }
  }

  function initAutoLaunch() {
    var checkbox = byId('toggle-auto-launch');
    var options = byId('auto-launch-options');
    var environment = byId('auto-launch-environment');
    if (!checkbox || !options || !environment) return;

    var sync = function () {
      options.classList.toggle('hidden', !checkbox.checked);
      options.style.display = checkbox.checked ? 'block' : 'none';
    };

    checkbox.checked = read('autoLaunchEnabled', 'false') === 'true';
    environment.value = read('autoLaunchEnv', 'about:blank');
    sync();

    checkbox.addEventListener('change', function () {
      write('autoLaunchEnabled', checkbox.checked ? 'true' : 'false');
      sync();
    });
    environment.addEventListener('change', function () {
      write('autoLaunchEnv', environment.value);
    });
  }

  function initPanic() {
    var shortcut = byId('panicShortcut');
    var link = byId('panicLink');
    var decoy = byId('decoySelect');
    var save = byId('savePanic');
    if (!shortcut || !link || !save) return;

    var panicKey = read('panicKey', 'b');
    var panicUrl = read('panicUrl', 'https://classroom.google.com');
    var panicBlocker = read('panicBlocker', 'goguardian');
    var tempKey = panicKey;

    shortcut.value = panicKey ? 'Key: ' + panicKey.toUpperCase() : '';
    link.value = panicUrl;
    if (decoy) decoy.value = panicBlocker;

    shortcut.addEventListener('keydown', function (event) {
      event.preventDefault();
      if (['Control', 'Shift', 'Alt', 'Meta', 'Escape'].indexOf(event.key) !== -1) return;
      if (!event.key || event.key.length > 1) return;
      tempKey = event.key.toLowerCase();
      shortcut.value = 'Key: ' + event.key.toUpperCase();
    });

    save.addEventListener('click', function () {
      write('panicKey', tempKey || 'b');
      write('panicUrl', link.value.trim() || 'https://classroom.google.com');
      if (decoy) write('panicBlocker', decoy.value || 'goguardian');

      save.textContent = 'Saved!';
      save.style.background = '#10b981';
      setTimeout(function () {
        save.textContent = 'Save panic settings';
        save.style.background = '';
      }, 2000);
    });
  }

  /* The colour box should show the colour the site is actually using: the
     saved custom accent, or whatever accent the current background has. */
  function themeAccent() {
    var key = window.NXThemes && window.NXThemes.current ? window.NXThemes.current() : 'purple';
    var pal = window.NXThemes && window.NXThemes.palettes ? window.NXThemes.palettes[key] : null;
    return (pal && pal.accent) || '#8b00ff';
  }

  function themeChoices() {
    var list = window.NXThemes && window.NXThemes.list ? window.NXThemes.list : [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i] || {};
      var key = item.key || item.value || '';
      if (!key) continue;
      out.push({ key: key, name: item.name || key });
    }
    return out;
  }

  /* The settings stylesheet has no switch of its own, so give this one its
     track and knob here. */
  function initSwitchStyles() {
    if (byId('nx-switch-styles')) return;
    var style = document.createElement('style');
    style.id = 'nx-switch-styles';
    style.textContent = [
      '#nxLinkPages + .slider::before{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.45);transition:transform .18s ease;}',
      '#nxLinkPages:checked + .slider::before{transform:translateX(22px);}',
      '#nxLinkPages:focus-visible + .slider{outline:2px solid var(--accent,#ffb25e);outline-offset:2px;}'
    ].join('');
    (document.head || document.documentElement).appendChild(style);
  }

  /* Customization panel. Built here so the page picks it up without touching
     its markup: accent colour, text size, font, the theme animations, and the
     switch that shares this background with the chat page. */
  function initCustomization() {
    var page = document.querySelector('.settings-standalone-container');
    if (!page || byId('nx-custom-section')) return;

    initSwitchStyles();

    var section = document.createElement('div');
    section.className = 'setting-section';
    section.id = 'nx-custom-section';
    section.innerHTML =
      '<h3><i class="fas fa-sliders-h" style="margin-right:8px;"></i>Customization</h3>' +
      '<p class="setting-label">Fine-tune the look. These sit on top of whichever background you pick and are saved to this browser.</p>' +
      '<div style="display:flex;flex-wrap:wrap;gap:22px;align-items:flex-end;">' +
        '<div><label for="nxCustomAccent" class="setting-label" style="display:block;">Accent colour</label>' +
          '<div style="display:flex;align-items:center;gap:10px;">' +
            '<input type="color" id="nxCustomAccent" value="#e07a00" aria-label="Accent colour" style="width:58px;height:40px;padding:3px;border-radius:8px;cursor:pointer;">' +
            '<button type="button" id="nxCustomAccentReset" class="save-btn">Use theme colour</button>' +
          '</div>' +
        '</div>' +
        '<div><label for="nxCustomText" class="setting-label" style="display:block;">Text size</label>' +
          '<select id="nxCustomText" class="settings-input" style="min-width:160px;cursor:pointer;">' +
            '<option value="small">Small</option><option value="normal" selected>Normal</option><option value="large">Large</option>' +
          '</select>' +
        '</div>' +
        '<div><label for="nxCustomFont" class="setting-label" style="display:block;">Font</label>' +
          '<select id="nxCustomFont" class="settings-input" style="min-width:170px;cursor:pointer;">' +
            '<option value="default">Default</option><option value="sans">Clean sans</option><option value="mono">Monospace</option><option value="rounded">Rounded</option>' +
          '</select>' +
        '</div>' +
        '<label for="nxCustomMotion" style="display:flex;align-items:center;gap:9px;font-size:0.92rem;padding-bottom:10px;cursor:pointer;">' +
          '<input type="checkbox" id="nxCustomMotion" checked style="width:18px;height:18px;cursor:pointer;">Theme animations</label>' +
      '</div>' +
      '<p id="nxCustomHint" style="color:var(--text-muted);font-size:0.82rem;margin:14px 0 0;">Using the background&#39;s own accent colour.</p>' +
      '<button type="button" id="nxCustomResetAll" class="save-btn">Reset customization</button>' +
      '<div style="margin-top:24px;padding-top:20px;border-top:1px solid var(--border-color);">' +
        '<h3 style="font-size:1.05rem;"><i class="fas fa-link" style="margin-right:8px;"></i>Chat page</h3>' +
        '<label for="nxLinkPages" style="display:flex;align-items:center;gap:12px;font-size:0.92rem;cursor:pointer;">' +
          '<span class="switch" style="position:relative;display:inline-block;width:46px;height:24px;flex:0 0 auto;">' +
            '<input type="checkbox" id="nxLinkPages" checked style="position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer;">' +
            '<span class="slider" style="position:absolute;inset:0;background:#444;border-radius:24px;transition:background .2s;pointer-events:none;"></span>' +
          '</span>' +
          '<span>Same background on chat and homepage</span>' +
        '</label>' +
        '<p id="nxLinkHint" style="color:var(--text-muted);font-size:0.82rem;margin:10px 0 0;padding-left:58px;">Chat uses the background you pick above.</p>' +
        '<div id="nxChatThemeRow" style="display:none;margin-top:16px;padding-left:58px;">' +
          '<label for="nxChatTheme" class="setting-label" style="display:block;">Chat background</label>' +
          '<select id="nxChatTheme" class="settings-input" style="min-width:220px;cursor:pointer;"></select>' +
        '</div>' +
      '</div>';

    var bgCurrent = page.querySelector('.nx-bg-current');
    var bgSection = bgCurrent && bgCurrent.closest ? bgCurrent.closest('.setting-section') : null;
    if (bgSection && bgSection.parentNode) bgSection.parentNode.insertBefore(section, bgSection.nextSibling);
    else page.insertBefore(section, page.firstChild);

    var link = byId('nxLinkPages');
    var linkPill = link && link.nextElementSibling;
    function paintPill() {
      if (!linkPill) return;
      linkPill.style.background = link.checked ? currentAccent('#e07a00') : '#444';
      linkPill.style.boxShadow = link.checked ? '0 0 10px ' + currentAccent('#e07a00') : 'none';
    }

    var api = window.NXCustom;
    var accent = byId('nxCustomAccent');
    var text = byId('nxCustomText');
    var font = byId('nxCustomFont');
    var motion = byId('nxCustomMotion');
    var hint = byId('nxCustomHint');
    var resetAccent = byId('nxCustomAccentReset');
    var resetAll = byId('nxCustomResetAll');

    if (api && accent && text && font && motion && hint && resetAccent && resetAll) {
      var current = api.read();
      accent.value = current.accent || themeAccent();
      text.value = current.text;
      font.value = current.font;
      motion.checked = current.motion !== false;
      hint.textContent = current.accent
        ? 'Your own accent colour is on top of this background.'
        : 'Using the background\u2019s own accent colour.';

      accent.addEventListener('input', function () {
        api.set({ accent: accent.value });
        hint.textContent = 'Your own accent colour is on top of this background.';
      });

      text.addEventListener('change', function () {
        api.set({ text: text.value });
      });

      font.addEventListener('change', function () {
        api.set({ font: font.value });
      });

      motion.addEventListener('change', function () {
        api.set({ motion: motion.checked });
        hint.textContent = motion.checked ? 'Theme animations are on.' : 'Theme animations are off.';
      });

      resetAccent.addEventListener('click', function () {
        api.set({ accent: '' });
        accent.value = themeAccent();
        hint.textContent = 'Using the background\u2019s own accent colour.';
        paintPill();
      });

      resetAll.addEventListener('click', function () {
        var fresh = api.reset();
        accent.value = fresh.accent || themeAccent();
        text.value = fresh.text;
        font.value = fresh.font;
        motion.checked = fresh.motion !== false;
        hint.textContent = 'Customization reset.';
        paintPill();
      });

      /* Switching background should refresh the box when no custom accent is set. */
      window.addEventListener('nx-theme-change', function () {
        if (!api.read().accent) accent.value = themeAccent();
        paintPill();
      });
    }

    /* Chat page: same background, or its own. */
    var chatRow = byId('nxChatThemeRow');
    var chatSelect = byId('nxChatTheme');
    var linkHint = byId('nxLinkHint');
    if (!link || !chatRow || !chatSelect || !linkHint) return;

    var choices = themeChoices();
    var html = '<option value="">Chat\u2019s own dark look</option>';
    for (var i = 0; i < choices.length; i++) {
      html += '<option value="' + choices[i].key + '">' + choices[i].name + '</option>';
    }
    chatSelect.innerHTML = html;

    link.checked = read('nx_link_pages', '1') !== '0';
    var savedChat = read('nx_chat_theme', '');
    if (savedChat && chatSelect.querySelector('option[value="' + savedChat.replace(/"/g, '\\"') + '"]')) {
      chatSelect.value = savedChat;
    }

    function syncChat() {
      chatRow.style.display = link.checked ? 'none' : 'block';
      paintPill();
      if (link.checked) {
        linkHint.textContent = 'Chat uses the background you pick above.';
      } else if (chatSelect.value) {
        linkHint.textContent = 'Chat has its own background: ' +
          chatSelect.options[chatSelect.selectedIndex].text + '.';
      } else {
        linkHint.textContent = 'Chat keeps its own dark look.';
      }
    }

    link.addEventListener('change', function () {
      write('nx_link_pages', link.checked ? '1' : '0');
      syncChat();
    });

    chatSelect.addEventListener('change', function () {
      if (chatSelect.value) write('nx_chat_theme', chatSelect.value);
      else {
        try { localStorage.removeItem('nx_chat_theme'); } catch (e) {}
      }
      syncChat();
    });

    syncChat();
  }

  function init() {
    initTabs();
    initSplash();
    initIframe();
    initCloseWarning();
    initCloak();
    initAutoLaunch();
    initPanic();
    initSitePrefs();
    initCustomization();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
