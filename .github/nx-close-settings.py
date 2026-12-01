import pathlib

root = pathlib.Path('.')


def patch(rel, old, new):
    path = root / rel
    text = path.read_text(encoding='utf-8')
    count = text.count(old)
    if count != 1:
        raise SystemExit('%s: expected 1 match, found %d' % (rel, count))
    path.write_text(text.replace(old, new), encoding='utf-8')
    print('patched ' + rel)


# Cache-bust the guard in the service worker and on the home page.
patch('ad-sw.js', 'nx-close-guard.js?v=20261201close1', 'nx-close-guard.js?v=20261201close2')
patch('index.html', 'nx-close-guard.js?v=20261201close1', 'nx-close-guard.js?v=20261201close2')

# Settings page: a new Game Exit Warning section after Game Display.
anchor = """        back button \u2014 a few games stay black inside it. Cloaking / about:blank shell only works when the player is enabled.
      </div>
    </div>

    <div class="setting-section" style="margin-bottom: 35px;">
      <h3 style="color: #ffab40; margin-bottom: 12px; font-size: 1.2rem;"><i class="fas fa-mask\""""
replacement = """        back button \u2014 a few games stay black inside it. Cloaking / about:blank shell only works when the player is enabled.
      </div>
    </div>

    <div class="setting-section" style="margin-bottom: 35px;">
      <h3 style="color: #ffab40; margin-bottom: 12px; font-size: 1.2rem;"><i class="fas fa-shield-alt" style="margin-right: 8px;"></i>Game Exit Warning</h3>
      <div style="display: flex; align-items: flex-start; gap: 10px; margin-top: 10px;">
        <input type="checkbox" id="toggle-close-warning" style="cursor: pointer; width: 18px; height: 18px; margin-top: 2px;" checked>
        <label for="toggle-close-warning" class="setting-label" style="margin: 0; cursor: pointer; font-size: 0.95rem; color: #ccc; line-height: 1.4;">
          Warn me before closing a game
        </label>
      </div>
      <p class="setting-label" style="color: #999; font-size: 0.85rem; margin: 10px 0 0 0; line-height: 1.45;">
        When this is on, your browser asks before a game tab closes, so you do not lose your progress by accident. Turn it off if you would rather close games without the pop-up.
      </p>
    </div>

    <div class="setting-section" style="margin-bottom: 35px;">
      <h3 style="color: #ffab40; margin-bottom: 12px; font-size: 1.2rem;"><i class="fas fa-mask\""""
patch('Settings/settings.html', anchor, replacement)

# Standalone settings controller.
fn = """  /* Settings -> Game Exit Warning. nx-close-guard.js reads this key before
     it shows the browser's "Leave site?" pop-up on a game tab. */
  function initCloseWarning() {
    var checkbox = byId('toggle-close-warning');
    if (!checkbox) return;
    checkbox.checked = read('nx_close_warning', 'true') !== 'false';
    checkbox.addEventListener('change', function () {
      write('nx_close_warning', checkbox.checked ? 'true' : 'false');
    });
  }

  function initCloak() {"""
patch('Settings/standalone-settings.js', '  function initCloak() {', fn)
patch('Settings/standalone-settings.js', '    initSplash();\n    initIframe();\n    initCloak();', '    initSplash();\n    initIframe();\n    initCloseWarning();\n    initCloak();')

# New homepage settings page.
stealth_start = """            <section class="settings-card">
                <h3>
                    <svg class="icon-inline" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z"/></svg>
                    Stealth &amp; Cloaking"""
new_card = """            <section class="settings-card">
                <h3>
                    <svg class="icon-inline" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z"/></svg>
                    Game Exit Warning
                </h3>
                <p class="subtitle">Ask before a game tab closes so you do not lose your progress by accident.</p>
                <div class="setting-row">
                    <label for="closeWarningToggle">Warn me before closing a game</label>
                    <label class="switch">
                        <input type="checkbox" id="closeWarningToggle" checked>
                        <span class="slider"></span>
                    </label>
                </div>
            </section>

            <section class="settings-card">
                <h3>
                    <svg class="icon-inline" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z"/></svg>
                    Stealth &amp; Cloaking"""
patch('Settings/newsettings.html', stealth_start, new_card)

patch('Settings/newsettings.js', '    const ANIM_KEY = "nxos_ui_anim";', '    const ANIM_KEY = "nxos_ui_anim";\n    const CLOSE_WARNING_KEY = "nx_close_warning";')
block = """    // Game exit warning: nx-close-guard.js reads this key on game pages.
    const closeWarningToggle = document.getElementById("closeWarningToggle");
    if (closeWarningToggle) {
        closeWarningToggle.checked = localStorage.getItem(CLOSE_WARNING_KEY) !== "false";
        closeWarningToggle.addEventListener("change", () => {
            localStorage.setItem(CLOSE_WARNING_KEY, closeWarningToggle.checked ? "true" : "false");
        });
    }

    const clearBtn = document.getElementById("clearDataBtn");"""
patch('Settings/newsettings.js', '    const clearBtn = document.getElementById("clearDataBtn");', block)

print('all settings patches applied')
