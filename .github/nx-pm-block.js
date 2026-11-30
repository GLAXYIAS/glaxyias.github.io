    // --- ADMIN MASTER PM LOG ---
    // The flat rows are grouped into one card per conversation, so the log
    // reads like the real chats: the two names sit at the top of each box and
    // the messages run in order inside it.
    function pmLogEscape(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function pmLogTime(value) {
        const when = new Date(value);
        return isNaN(when.getTime()) ? 'unknown time' : when.toLocaleString();
    }

    function pmLogPerson(name) {
        const clean = String(name == null ? '' : name).replace(/^@/, '').trim();
        const initial = (clean.charAt(0) || '?').toUpperCase();
        return `<span class="pm-log-person"><span class="pm-log-avatar">${pmLogEscape(initial)}</span><span class="pm-log-username">${pmLogEscape(clean || 'Unknown')}</span></span>`;
    }

    const PM_LOG_CARD_LIMIT = 80;

    window.nxTogglePmOlder = function (button) {
        const card = button.closest('.pm-log-card');
        if (!card) return;
        const open = card.classList.toggle('show-all');
        const count = button.dataset.count || '0';
        button.textContent = open ? 'Show less' : `Show ${count} earlier message${count === '1' ? '' : 's'}`;
    };

    function buildPmLogCard(convo) {
        const names = convo.users[0].toLowerCase() === convo.users[1].toLowerCase()
            ? [convo.users[0]]
            : convo.users;
        const people = names.map(pmLogPerson).join('<span class="pm-log-arrow" aria-hidden="true">↔</span>');
        const meta = `${convo.messages.length} message${convo.messages.length === 1 ? '' : 's'} · last ${pmLogEscape(pmLogTime(convo.last.created_at))}`;

        const olderCount = Math.max(0, convo.messages.length - PM_LOG_CARD_LIMIT);
        const older = olderCount ? convo.messages.slice(0, olderCount) : [];
        const recent = olderCount ? convo.messages.slice(olderCount) : convo.messages;
        const leftName = names[0].toLowerCase();

        const row = (pm, isOlder) => {
            const sender = pm.sender_username || pm.sender_handle || 'Unknown';
            const unread = !(pm.is_read === true || pm.is_read === 1 || pm.is_read === '1');
            return `
                <div class="pm-log-msg ${String(sender).toLowerCase() === leftName ? 'from-left' : 'from-right'}${isOlder ? ' pm-log-older' : ''}">
                    <div class="pm-log-bubble">
                        <div class="pm-log-bubble-top">
                            <strong>${pmLogEscape(sender)}</strong>
                            <span class="pm-log-time">${pmLogEscape(pmLogTime(pm.created_at))}</span>
                            ${unread ? '<span class="pm-log-unread">UNREAD</span>' : ''}
                        </div>
                        <div class="pm-log-text">${renderMessageBody(stripBubbleMarkers(pm.content))}</div>
                    </div>
                    <button type="button" class="pm-log-delete" title="Delete this message" aria-label="Delete this message" onclick="deletePrivateMsg('${pmLogEscape(pm.id)}')">✕</button>
                </div>`;
        };

        return `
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
            </article>`;
    }

    window.fetchAdminPrivateMessages = async function() {
        const container = document.getElementById('admin-pm-container');
        if (!container || !currentUserIsAdmin) return;

        try {
            const res = await fetch(`${TURSO_API_BASE}/private-messages`, {
                headers: TURSO_HEADERS
            });
            const pmRaw = await res.json();
            const pmData = unwrapList(pmRaw, 'messages');

            if (!pmData || pmData.length === 0) {
                container.innerHTML = '<p class="pm-log-empty">No private messages found in database.</p>';
                return;
            }

            // Newest first, then grouped by who was talking.
            pmData.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

            if (!document.getElementById('admin-pm-search')) {
                const search = document.createElement('input');
                search.id = 'admin-pm-search';
                search.type = 'search';
                search.placeholder = 'Search chats by user or message…';
                search.style.cssText = 'width:100%;max-width:420px;margin:0 0 12px;padding:10px;background:var(--bg-dark);border:1px solid var(--border-soft);color:#fff;border-radius:6px;';
                container.parentElement && container.parentElement.insertBefore(search, container);
                search.addEventListener('input', () => {
                    const q = search.value.toLowerCase().trim();
                    let shown = 0;
                    container.querySelectorAll(':scope > .pm-log-card').forEach(card => {
                        const match = !q || (card.textContent || '').toLowerCase().includes(q);
                        card.style.display = match ? '' : 'none';
                        if (match) shown++;
                    });
                    let empty = document.getElementById('admin-pm-no-match');
                    if (q && shown === 0) {
                        if (!empty) {
                            empty = document.createElement('p');
                            empty.id = 'admin-pm-no-match';
                            empty.className = 'pm-log-empty';
                            empty.textContent = 'No chats match that search.';
                            container.appendChild(empty);
                        }
                        empty.style.display = '';
                    } else if (empty) {
                        empty.style.display = 'none';
                    }
                });
            }

            const conversations = new Map();
            pmData.forEach(pm => {
                const sender = String(pm.sender_username || pm.sender_handle || 'Unknown');
                const recipient = String(pm.recipient_username || pm.recipient_handle || 'Unknown');
                const key = [sender.toLowerCase(), recipient.toLowerCase()].sort().join('|');
                if (!conversations.has(key)) {
                    conversations.set(key, { key, users: [sender, recipient], messages: [] });
                }
                conversations.get(key).messages.push(pm);
            });

            const ordered = Array.from(conversations.values());
            ordered.forEach(convo => {
                convo.messages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
                convo.last = convo.messages[convo.messages.length - 1];
            });
            ordered.sort((a, b) => new Date(b.last.created_at) - new Date(a.last.created_at));

            container.innerHTML = ordered.map(buildPmLogCard).join('');
            const searchBox = document.getElementById('admin-pm-search');
            if (searchBox && searchBox.value.trim()) searchBox.dispatchEvent(new Event('input'));
        } catch (err) {
            console.error("Failed to load PM log:", err);
            container.innerHTML = '<p style="color:#ff4444;">Error fetching private messages.</p>';
        }
    };

