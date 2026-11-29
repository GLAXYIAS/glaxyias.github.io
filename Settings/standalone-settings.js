/* Standalone Settings page controller.
 * The homepage keeps its own settings modal in JS/main.js; this file only
 * handles the controls on Settings/settings.html so that page works without
 * loading the entire game dashboard bundle.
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

  function initCloak() {
    var select = byId('cloakSelector');
    if (!select) return;
    var saved = read('savedCloak', '');
    if (saved && select.querySelector('option[value="' + saved.replace(/"/g, '\\"') + '"]')) {
      select.value = saved;
    }
    select.addEventListener('change', function () {
      if (select.value === 'none') {
        try { localStorage.removeItem('savedCloak'); } catch (e) {}
      } else {
        write('savedCloak', select.value);
      }
    });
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

      save.textContent = 'Saved Successfully!';
      save.style.background = '#10b981';
      setTimeout(function () {
        save.textContent = 'Save Panic Settings';
        save.style.background = '#8b00ff';
      }, 2000);
    });
  }

  /* The colour box should show the colour the site is actually using: the
     saved custom accent, or whatever accent the current background has. */
  function themeAccent() {
    var key = window.NXThemes && window.NXThemes.current ? window.NXThemes.current() : 'purple';
    var pal = window.NXThemes && window.NXThemes.palettes ? window.NXThemes.palettes[key] : null;
    return (pal && pal.accent) || '#e07a00';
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

  /* backgrounds.css paints this page from four orange variables and a black
     fill, so it kept its own colours while the homepage showed the picked
     background. Point those variables at the theme and the whole page follows,
     including live background changes. */
  function initThemeSync() {
    var root = document.documentElement;
    var vars = {
      '--nx-orange': 'var(--accent, #e07a00)',
      '--nx-orange-text': 'var(--text-main, #f0922a)',
      '--nx-orange-soft': 'var(--text-muted, #b86a12)',
      '--nx-orange-hover': 'var(--accent-hover, #f59e0b)'
    };
    Object.keys(vars).forEach(function (name) {
      root.style.setProperty(name, vars[name], 'important');
    });

    if (byId('nx-settings-theme')) return;
    var style = document.createElement('style');
    style.id = 'nx-settings-theme';
    style.textContent = [
      'html body{background:var(--bg-dashboard,#000)!important;}',
      'html body .settings-standalone-container{background:var(--bg-dashboard,#000)!important;}',
      'html body .settings-standalone-container .setting-section{background:var(--bg-sidebar,#000)!important;border-color:var(--border-color,var(--accent))!important;}',
      'html body .settings-standalone-container a[href="../index.html"],html body .settings-standalone-container button,html body .settings-standalone-container .save-btn{background:var(--bg-dashboard,#000)!important;border-color:var(--accent)!important;color:var(--accent)!important;}',
      'html body .settings-standalone-container a[href="../index.html"]:hover,html body .settings-standalone-container button:hover,html body .settings-standalone-container .save-btn:hover{background:var(--bg-sidebar,#000)!important;color:var(--accent-hover,var(--accent))!important;border-color:var(--accent-hover,var(--accent))!important;}',
      'html body .settings-standalone-container select,html body .settings-standalone-container input,html body .settings-standalone-container textarea{background:var(--bg-dashboard,#000)!important;border-color:var(--border-color,var(--accent))!important;color:var(--text-main,#f0922a)!important;}',
      'html body .settings-standalone-container select option{background:var(--bg-sidebar,#000)!important;color:var(--text-main,#f0922a)!important;}',
      'html body .settings-standalone-container input[type="checkbox"],html body .settings-standalone-container input[type="radio"]{accent-color:var(--accent,#e07a00)!important;}',
      'html body .settings-standalone-container .nx-bg-choice{border-color:var(--border-color,var(--accent))!important;}',
      'html body .settings-standalone-container .nx-bg-choice.is-active,html body .settings-standalone-container .nx-bg-choice[aria-pressed="true"]{border-color:var(--accent)!important;box-shadow:0 0 0 2px var(--border-color,var(--accent))!important;}'
    ].join('');
    (document.head || document.documentElement).appendChild(style);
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
    initThemeSync();
    initSplash();
    initIframe();
    initCloak();
    initAutoLaunch();
    initPanic();
    initCustomization();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
