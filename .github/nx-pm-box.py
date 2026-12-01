#!/usr/bin/env python3
"""Admin PM log: grey boxes that show the names and open when clicked."""
from pathlib import Path

js_path = Path("chat/chat.js")
html_path = Path("chat/chat.html")

TOGGLE_OLD = r"""        button.textContent = open ? 'Show less' : `Show ${count} earlier message${count === '1' ? '' : 's'}`;
    };
"""

TOGGLE_NEW = r"""        button.textContent = open ? 'Show less' : `Show ${count} earlier message${count === '1' ? '' : 's'}`;
    };

    // The grey box opens and closes when its front is clicked.
    window.nxTogglePmThread = function (head) {
        const card = head.closest('.pm-log-card');
        if (!card) return;
        const open = card.classList.toggle('open');
        head.setAttribute('aria-expanded', open ? 'true' : 'false');
        const label = card.querySelector('.pm-log-open-label');
        if (label) label.textContent = open ? 'Hide messages' : 'Open chat';
    };

    window.nxPmHeadKey = function (event, head) {
        if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
        event.preventDefault();
        window.nxTogglePmThread(head);
    };
"""

CARD_OLD = r"""        return `
            <article class="pm-log-card" data-pm-key="${pmLogEscape(convo.key)}">
                <header class="pm-log-card-head">
                    <div class="pm-log-people">${people}</div>
                    <div class="pm-log-meta">${meta}</div>
                    ${older.length ? `<button type="button" class="pm-log-more" data-count="${older.length}" onclick="nxTogglePmOlder(this)">Show ${older.length} earlier message${older.length === 1 ? '' : 's'}</button>` : ''}
                </header>
                <div class="pm-log-thread">
                    ${older.map(pm => row(pm, true)).join('')}
                    ${recent.map(pm => row(pm, false)).join('')}
                </div>
            </article>`;"""

CARD_NEW = r"""        return `
            <article class="pm-log-card" data-pm-key="${pmLogEscape(convo.key)}">
                <div class="pm-log-card-head" role="button" tabindex="0" aria-expanded="false" onclick="nxTogglePmThread(this)" onkeydown="nxPmHeadKey(event, this)">
                    <div class="pm-log-people">${people}</div>
                    <div class="pm-log-summary">
                        <div class="pm-log-meta">${meta}</div>
                        <span class="pm-log-open-label">Open chat</span>
                    </div>
                    <span class="pm-log-chevron" aria-hidden="true">▾</span>
                </div>
                <div class="pm-log-thread">
                    ${older.length ? `<button type="button" class="pm-log-more" data-count="${older.length}" onclick="event.stopPropagation(); nxTogglePmOlder(this)">Show ${older.length} earlier message${older.length === 1 ? '' : 's'}</button>` : ''}
                    ${older.map(pm => row(pm, true)).join('')}
                    ${recent.map(pm => row(pm, false)).join('')}
                </div>
            </article>`;"""

js = js_path.read_text(encoding="utf-8")
if "nxTogglePmThread" in js:
    print("chat.js already boxed")
else:
    if TOGGLE_OLD not in js:
        raise SystemExit("toggle block not found in chat.js")
    js = js.replace(TOGGLE_OLD, TOGGLE_NEW, 1)
    if CARD_OLD not in js:
        raise SystemExit("card markup not found in chat.js")
    js = js.replace(CARD_OLD, CARD_NEW, 1)
    js_path.write_text(js, encoding="utf-8")
    print("chat.js patched ->", len(js), "bytes")

html = html_path.read_text(encoding="utf-8")
html = html.replace("nx-pm-log.css?v=20261130pmcards1", "nx-pm-log.css?v=20261201pmbox1")
html = html.replace("chat.js?v=20261130pmcards1", "chat.js?v=20261201pmbox1")
html_path.write_text(html, encoding="utf-8")
print("chat.html patched ->", len(html), "bytes")

js = js_path.read_text(encoding="utf-8")
html = html_path.read_text(encoding="utf-8")
problems = [t for t in ("nxTogglePmThread", "nxPmHeadKey", "pm-log-open-label") if t not in js]
problems += [t for t in ("nx-pm-log.css?v=20261201pmbox1", "chat.js?v=20261201pmbox1") if t not in html]
if problems:
    raise SystemExit("missing after patch: " + ", ".join(problems))
print("all pieces in place")
