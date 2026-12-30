/**
 * Null_X Crosshair Loader
 * Loads selected style from localStorage (nxos_crosshair).
 * Original inverted-pointer.js stays selectable as "original".
 */
(function () {
    const STORAGE_KEY = 'nxos_crosshair';
    const DEFAULT_STYLE = 'original';

    const CATALOG = {
        'original': { file: 'inverted-pointer.js', label: 'Upside-Down Mouse (Default)' },
        'cyan-hud': { file: 'cyan-pointer.js', label: 'Cyan HUD (Alt)' },
        'red-reticle': { file: 'red-pointer.js', label: 'Red Reticle' },
        'gold-lock': { file: 'gold-pointer.js', label: 'Gold Lock' },
        'minimal-dot': { file: 'minimal-pointer.js', label: 'Minimal Dot' },
        'neon-pulse': { file: 'neon-pointer.js', label: 'Neon Pulse' },
        'mono-sharp': { file: 'mono-pointer.js', label: 'Mono Sharp' },
        'purple-tactical': { file: 'purple-pointer.js', label: 'Purple Tactical' },
        'none': { file: 'none-pointer.js', label: 'None (System Cursor)' }
    };

    function getBasePath() {
        try {
            if (document.currentScript && document.currentScript.src) {
                return document.currentScript.src.replace(/[^/]+$/, '');
            }
        } catch (e) {}
        const known = document.querySelector('script[src*="focus-pointers/"]');
        if (known && known.src) return known.src.replace(/[^/]+$/, '');
        const path = window.location.pathname || '';
        if (/\/(?:preferences|study-groups|student-profile)\//i.test(path)) return '../focus-pointers/';
        return '/focus-pointers/';
    }

    const BASE = getBasePath();
    let currentScriptEl = null;
    let motionStyleEl = null;

    // Device settings with "reduce motion" switched on make the site stylesheet
    // cut every animation to 0.01ms, which froze the chosen crosshair into a
    // still picture. Copy the crosshair's own animation and transition values
    // back with !important so it keeps moving while the rest of the page stays calm.
    function keepAnimated(styleEl) {
        try {
            if (!styleEl || !styleEl.sheet) return;
            const key = styleEl.getAttribute('data-nx-crosshair') || 'default';
            if (motionStyleEl && motionStyleEl.isConnected && motionStyleEl.getAttribute('data-for-style') === key) return;
            const rules = styleEl.sheet.cssRules || [];
            const parts = [];
            for (let i = 0; i < rules.length; i++) {
                const rule = rules[i];
                if (!rule.selectorText || !rule.style) continue;
                let decl = '';
                const anim = rule.style.getPropertyValue('animation');
                if (anim) {
                    decl += 'animation:' + anim + ' !important;';
                } else {
                    const name = rule.style.getPropertyValue('animation-name');
                    if (name) {
                        decl += 'animation-name:' + name + ' !important;';
                        ['duration', 'timing-function', 'delay', 'iteration-count', 'direction', 'fill-mode', 'play-state'].forEach(function (prop) {
                            const value = rule.style.getPropertyValue('animation-' + prop);
                            if (value) decl += 'animation-' + prop + ':' + value + ' !important;';
                        });
                    }
                }
                const trans = rule.style.getPropertyValue('transition');
                if (trans) {
                    decl += 'transition:' + trans + ' !important;';
                } else {
                    const transProp = rule.style.getPropertyValue('transition-property');
                    if (transProp) {
                        decl += 'transition-property:' + transProp + ' !important;';
                        ['duration', 'timing-function', 'delay'].forEach(function (prop) {
                            const value = rule.style.getPropertyValue('transition-' + prop);
                            if (value) decl += 'transition-' + prop + ':' + value + ' !important;';
                        });
                    }
                }
                if (decl) parts.push(rule.selectorText + '{' + decl + '}');
            }
            if (!parts.length) return;
            if (motionStyleEl && motionStyleEl.parentNode) motionStyleEl.parentNode.removeChild(motionStyleEl);
            motionStyleEl = document.createElement('style');
            motionStyleEl.id = 'nx-crosshair-motion';
            motionStyleEl.setAttribute('data-for-style', key);
            motionStyleEl.textContent = '@media (prefers-reduced-motion: reduce){' + parts.join('') + '}';
            (document.head || document.documentElement).appendChild(motionStyleEl);
        } catch (e) {}
    }

    function keepAnimatedFromDom() {
        const active = document.querySelector('style[data-nx-crosshair]');
        if (active) { keepAnimated(active); return; }
        // The original style has no data tag, so look for its stylesheet directly.
        const styles = document.querySelectorAll('style');
        for (let i = styles.length - 1; i >= 0; i--) {
            const s = styles[i];
            if (s.id === 'nx-crosshair-motion') continue;
            if (s.textContent && s.textContent.indexOf('#unique-crosshair') !== -1) {
                keepAnimated(s);
                return;
            }
        }
    }

    function getSelected() {
        let v = localStorage.getItem(STORAGE_KEY);
        if (v === 'cyan-hud-original') v = 'original';
        return (v && CATALOG[v]) ? v : DEFAULT_STYLE;
    }

    function setSelected(id) {
        if (!CATALOG[id]) id = DEFAULT_STYLE;
        localStorage.setItem(STORAGE_KEY, id);
        applyStyle(id);
        syncPickers(id);
        return id;
    }

    function teardown() {
        if (currentScriptEl && currentScriptEl.parentNode) {
            currentScriptEl.parentNode.removeChild(currentScriptEl);
            currentScriptEl = null;
        }
        const old = document.getElementById('unique-crosshair');
        if (old) old.remove();
        document.querySelectorAll('style[data-nx-crosshair]').forEach(s => s.remove());
        if (motionStyleEl && motionStyleEl.parentNode) {
            motionStyleEl.parentNode.removeChild(motionStyleEl);
        }
        motionStyleEl = null;
        document.querySelectorAll('style').forEach(s => {
            const txt = s.textContent || '';
            if (txt.includes('#unique-crosshair') && !s.hasAttribute('data-nx-crosshair')) {
                s.remove();
            }
        });
        document.documentElement.classList.remove('crosshair-paused');
        window.__nxCrosshairActiveStyle = null;
    }

    function applyStyle(id) {
        if (!CATALOG[id]) id = DEFAULT_STYLE;
        teardown();

        const run = () => {
            const script = document.createElement('script');
            script.src = BASE + CATALOG[id].file + '?v=' + Date.now();
            script.async = false;
            script.dataset.nxCrosshairLoader = '1';
            script.onload = function () { setTimeout(keepAnimatedFromDom, 0); };
            script.onerror = function () {
                console.error('[NxCrosshair] Failed to load', script.src);
            };
            currentScriptEl = script;
            (document.body || document.head).appendChild(script);
        };

        if (!document.body && document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', run, { once: true });
        } else {
            run();
        }
    }

    function syncPickers(id) {
        document.querySelectorAll('#crosshair-style-select, select[data-crosshair-select]').forEach(sel => {
            if (sel.value !== id) sel.value = id;
        });
        document.querySelectorAll('[data-crosshair-id]').forEach(btn => {
            const on = btn.getAttribute('data-crosshair-id') === id;
            btn.classList.toggle('active', on);
            btn.classList.toggle('crosshair-option-active', on);
        });
    }

    function fillSelect(sel) {
        if (!sel || sel.dataset.nxFilled === '1') return;
        sel.innerHTML = Object.keys(CATALOG).map(id =>
            '<option value="' + id + '">' + CATALOG[id].label + '</option>'
        ).join('');
        sel.dataset.nxFilled = '1';
        sel.value = getSelected();
    }

    document.addEventListener('change', (e) => {
        const t = e.target;
        if (!t) return;
        if (t.id === 'crosshair-style-select' || t.matches('select[data-crosshair-select]')) {
            setSelected(t.value);
        }
    });
    document.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest && e.target.closest('[data-crosshair-id]');
        if (btn) {
            e.preventDefault();
            setSelected(btn.getAttribute('data-crosshair-id'));
        }
    });

    const mo = new MutationObserver(() => {
        document.querySelectorAll('#crosshair-style-select, select[data-crosshair-select]').forEach(fillSelect);
        syncPickers(getSelected());
        keepAnimatedFromDom();
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });

    window.NxCrosshair = {
        catalog: CATALOG,
        get: getSelected,
        set: setSelected,
        apply: applyStyle
    };

    function boot() {
        document.querySelectorAll('#crosshair-style-select, select[data-crosshair-select]').forEach(fillSelect);
        applyStyle(getSelected());
        syncPickers(getSelected());
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
