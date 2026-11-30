/**
 * Default cursor: the normal mouse pointer, flipped upside down.
 *
 * The arrow is the classic pointer shape rotated 180deg, so the tip points
 * down-right and sits exactly on the real mouse position. Hover, click and
 * text-field states stay animated, and the cursor still hides itself while
 * the educational overlay is open.
 */
(function () {
    const style = document.createElement('style');
    style.innerHTML = `
        /* Hide the normal desktop pointer everywhere */
        html, body, body * {
            cursor: none !important;
        }

        /* While the educational overlay is up: restore the normal cursor */
        html.crosshair-paused,
        html.crosshair-paused body,
        html.crosshair-paused body * {
            cursor: auto !important;
        }
        html.crosshair-paused #unique-crosshair {
            display: none !important;
            opacity: 0 !important;
            visibility: hidden !important;
        }

        /* Zero-size anchor that follows the real mouse position */
        #unique-crosshair {
            position: fixed;
            left: 0;
            top: 0;
            width: 0;
            height: 0;
            pointer-events: none !important;
            z-index: 2147483647 !important;
            transition: opacity 0.2s ease;
        }

        #unique-crosshair.crosshair-hidden {
            opacity: 0 !important;
        }

        /* The flipped pointer: rotate about the top-left corner (the tip),
           so the visible tip lands exactly on the mouse position. */
        #unique-crosshair .nx-mouse {
            position: absolute;
            left: 0;
            top: 0;
            width: 28px;
            height: 28px;
            transform-origin: 0 0;
            transform: rotate(180deg);
            transition: transform 0.12s ease;
            will-change: transform;
        }
        #unique-crosshair .nx-mouse-arrow {
            display: block;
            width: 100%;
            height: 100%;
            overflow: visible;
            filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.55));
            transition: filter 0.15s ease;
        }
        #unique-crosshair .nx-mouse-arrow path {
            fill: #ffffff;
            stroke: #101010;
            stroke-width: 1.5;
            stroke-linejoin: round;
            paint-order: stroke fill;
            transition: fill 0.15s ease, stroke 0.15s ease;
        }

        /* HOVERING A BUTTON / LINK / CARD: warmer and a little bigger */
        #unique-crosshair.targeting .nx-mouse {
            transform: rotate(180deg) scale(1.12);
        }
        #unique-crosshair.targeting .nx-mouse-arrow {
            filter: drop-shadow(0 0 6px rgba(255, 138, 0, 0.85)) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.5));
        }
        #unique-crosshair.targeting .nx-mouse-arrow path {
            fill: #ffe6c4;
            stroke: #ff8a00;
        }

        /* OVER A TEXT BOX: slightly smaller so the text stays readable */
        #unique-crosshair.text-input .nx-mouse {
            transform: rotate(180deg) scale(0.9);
        }
        #unique-crosshair.text-input .nx-mouse-arrow path {
            fill: #e8fbff;
            stroke: #0f6f80;
        }

        /* CLICKING: quick squish */
        #unique-crosshair.clicking .nx-mouse {
            transform: rotate(180deg) scale(0.84);
            transition: transform 0.07s ease;
        }
        #unique-crosshair.clicking .nx-mouse-arrow path {
            fill: #ffb066;
            stroke: #ff7a00;
        }

        /* Soft ring that pops out of the tip on every click */
        #unique-crosshair .nx-ripple {
            position: absolute;
            left: 0;
            top: 0;
            width: 0;
            height: 0;
            border-radius: 50%;
            border: 2px solid rgba(255, 138, 0, 0.95);
            opacity: 0;
            pointer-events: none;
        }
        #unique-crosshair.clicking .nx-ripple {
            animation: nxMouseRipple 0.42s ease-out;
        }
        @keyframes nxMouseRipple {
            0%   { width: 8px;  height: 8px;  margin: -4px  0 0 -4px;  opacity: 0.95; }
            100% { width: 46px; height: 46px; margin: -23px 0 0 -23px; opacity: 0; }
        }

        @media (prefers-reduced-motion: reduce) {
            #unique-crosshair .nx-mouse { transition: none; }
            #unique-crosshair.clicking .nx-ripple { animation: none; }
        }
    `;
    document.head.appendChild(style);

    // 2. Build the cursor elements
    const crosshair = document.createElement('div');
    crosshair.id = 'unique-crosshair';
    crosshair.className = 'crosshair-hidden';
    crosshair.innerHTML = `
        <span class="nx-ripple"></span>
        <div class="nx-mouse">
            <svg class="nx-mouse-arrow" viewBox="-1 -1 20 20" aria-hidden="true" focusable="false">
                <path d="M0 0 L0 15.5 L3.9 11.6 L6.8 18.2 L9.9 16.8 L7.1 10.4 L12.6 10.4 Z"></path>
            </svg>
        </div>
    `;
    document.body.appendChild(crosshair);

    // ---- Educational overlay gate ----
    // Cursor stays off until #educational-cloak is gone / hidden.
    let crosshairEnabled = false;

    function isEducationalCloakActive() {
        if (localStorage.getItem('disableStudyCloak') === 'true') return false;
        const cloak = document.getElementById('educational-cloak');
        if (!cloak) return false;
        if (cloak.classList.contains('hidden')) return false;
        try {
            const cs = window.getComputedStyle(cloak);
            if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
        } catch (e) {}
        return true;
    }

    function pauseCrosshair() {
        crosshairEnabled = false;
        document.documentElement.classList.add('crosshair-paused');
        crosshair.classList.add('crosshair-hidden');
    }

    function resumeCrosshair() {
        crosshairEnabled = true;
        document.documentElement.classList.remove('crosshair-paused');
    }

    function waitForCloakThenEnable() {
        if (!isEducationalCloakActive()) {
            resumeCrosshair();
            return;
        }
        pauseCrosshair();

        const cloak = document.getElementById('educational-cloak');
        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            try { observer.disconnect(); } catch (e) {}
            clearInterval(poll);
            clearTimeout(maxWait);
            resumeCrosshair();
        };

        const observer = new MutationObserver(() => {
            if (!isEducationalCloakActive()) finish();
        });
        if (cloak) {
            observer.observe(cloak, { attributes: true, attributeFilter: ['class', 'style'] });
        }

        const poll = setInterval(() => {
            if (!isEducationalCloakActive()) finish();
        }, 200);

        const maxWait = setTimeout(finish, 15000);
    }

    if (isEducationalCloakActive()) {
        pauseCrosshair();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', waitForCloakThenEnable);
    } else {
        waitForCloakThenEnable();
    }

    // Click / tap state with a short guarantee timer
    let flareTimeout;
    const startFlare = () => {
        if (!crosshairEnabled) return;
        crosshair.classList.add('clicking');
        clearTimeout(flareTimeout);
    };

    const stopFlare = () => {
        if (!crosshairEnabled) return;
        flareTimeout = setTimeout(() => {
            crosshair.classList.remove('clicking');
        }, 200);
    };

    function isInteractive(target) {
        if (!target || !target.tagName) return false;
        const tag = target.tagName.toLowerCase();
        if (tag === 'a' || tag === 'button' || tag === 'iframe' || tag === 'select' ||
            tag === 'label' || tag === 'summary') return true;
        if (target.style && target.style.cursor === 'pointer') return true;
        try {
            if (target.closest && target.closest('a, button, iframe, [role="button"], .game-card, .game-container, .clickable, [data-game-id], [onclick]')) return true;
        } catch (e) {}
        return false;
    }

    // 3. Follow the real pointer
    window.addEventListener('mousemove', (e) => {
        if (!crosshairEnabled) return;

        crosshair.style.left = e.clientX + 'px';
        crosshair.style.top = e.clientY + 'px';
        crosshair.classList.remove('crosshair-hidden');

        const target = e.target;
        if (!target) return;

        const tag = target.tagName ? target.tagName.toLowerCase() : '';
        const isTextInput = (
            tag === 'input' ||
            tag === 'textarea' ||
            target.isContentEditable === true ||
            (typeof target.getAttribute === 'function' && target.getAttribute('contenteditable') === 'true')
        );

        if (isTextInput) {
            crosshair.classList.add('text-input');
            crosshair.classList.remove('targeting');
        } else {
            crosshair.classList.remove('text-input');
            if (isInteractive(target)) {
                crosshair.classList.add('targeting');
            } else {
                crosshair.classList.remove('targeting');
            }
        }
    });

    // Touchscreen dragging
    window.addEventListener('touchmove', (e) => {
        if (!crosshairEnabled) return;
        if (e.touches.length > 0) {
            crosshair.style.left = e.touches[0].clientX + 'px';
            crosshair.style.top = e.touches[0].clientY + 'px';
            crosshair.classList.remove('crosshair-hidden');
        }
    }, { passive: true });

    // Hide when the pointer leaves the window
    document.addEventListener('mouseleave', () => {
        if (!crosshairEnabled) return;
        crosshair.classList.add('crosshair-hidden');
    });
    document.addEventListener('mouseenter', () => {
        if (!crosshairEnabled) return;
        crosshair.classList.remove('crosshair-hidden');
    });

    window.addEventListener('mousedown', startFlare);
    window.addEventListener('mouseup', stopFlare);
    window.addEventListener('touchstart', startFlare, { passive: true });
    window.addEventListener('touchend', stopFlare, { passive: true });
})();
