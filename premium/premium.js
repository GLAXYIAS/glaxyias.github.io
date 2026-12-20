/* NULL Grades plans and Null_Premium page. Reads plan data from the nx-members
   worker. No prices or limits are decided in the browser. */
(function () {
  'use strict';

  var NXM = window.NXMembers;
  if (!NXM) return;
  var API = NXM.API;
  var esc = NXM.esc;

  var state = {
    tiers: [],
    paymentsReady: { any: false, pro: false, premium: false },
    siteLimitSeconds: 70 * 3600,
    me: null,
    signedInChecked: false,
    upcoming: [],
    upcomingLoaded: false,
    early: [],
    notice: '',
    noticeKind: '',
    busy: false
  };

  function byId(id) { return document.getElementById(id); }

  function fmtTime(seconds) {
    var total = Math.max(0, Math.round(Number(seconds) || 0));
    var hours = Math.floor(total / 3600);
    var mins = Math.floor((total % 3600) / 60);
    if (hours && mins) return hours + ' h ' + mins + ' min';
    if (hours) return hours + ' h';
    if (mins) return mins + ' min';
    return total > 0 ? total + ' sec' : '0 min';
  }

  function fmtDate(value) {
    if (!value) return '';
    var d = new Date(value);
    if (isNaN(d.getTime())) return '';
    try {
      return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    } catch (e) {
      return d.toISOString().slice(0, 10);
    }
  }

  function percent(used, limit) {
    if (!(limit > 0)) return 0;
    return Math.max(0, Math.min(100, Math.round((Number(used) / Number(limit)) * 100)));
  }

  function barClass(used, limit) {
    var p = percent(used, limit);
    if (p >= 100) return ' is-full';
    if (p >= 80) return ' is-warn';
    return '';
  }

  function loginUrl(next) {
    return '/UBG/Login/login.html?next=' + encodeURIComponent(next || '/UBG/premium/');
  }

  function postJson(path, body) {
    return fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + NXM.getToken() },
      body: JSON.stringify(body || {})
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { ok: res.ok, status: res.status, data: data };
      });
    });
  }

  function setNotice(text, kind) {
    state.notice = text || '';
    state.noticeKind = kind || '';
    renderStatus();
  }

  function renderStatus() {
    var el = byId('nxp-status');
    if (!el) return;
    el.className = 'nxp-status' + (state.noticeKind ? ' is-' + state.noticeKind : '');
    var parts = [];
    if (state.notice) parts.push('<span>' + esc(state.notice) + '</span>');
    if (state.me) {
      parts.push('<span>Signed in as <strong>' + esc(state.me.username) + '</strong> · ' + esc(state.me.tierName) +
        (state.me.badge ? NXM.badgeHtml(state.me) : '') + '</span>');
    } else if (state.signedInChecked) {
      parts.push('<span>You are not signed in. ' + (NXM.getToken()
        ? 'Your sign-in has ended.'
        : 'Sign in to change your plan or vote.') + '</span>' +
        '<a href="' + loginUrl('/UBG/premium/') + '">Sign in</a>');
    }
    if (!parts.length) parts.push('<span>Loading plans…</span>');
    el.innerHTML = parts.join('');
  }

  function planButton(tier) {
    var me = state.me;
    if (me && me.tier === tier.id) {
      return '<span class="nxp-btn nxp-btn-current" aria-disabled="true">Your plan</span>';
    }
    if (tier.id === 'basic') {
      return '<span class="nxp-btn nxp-btn-ghost" aria-disabled="true">Free plan</span>';
    }
    if (!me) {
      return '<a class="nxp-btn" href="' + loginUrl('/UBG/premium/') + '">Sign in to choose ' + esc(tier.name) + '</a>';
    }
    var ready = !!(state.paymentsReady && state.paymentsReady[tier.id]);
    if (!ready) {
      return '<button type="button" class="nxp-btn nxp-btn-ghost" disabled>Card payments not on yet</button>';
    }
    var label = (me.rank < tier.rank) ? 'Upgrade to ' + tier.name : 'Switch to ' + tier.name;
    return '<button type="button" class="nxp-btn ' + (tier.id === 'premium' ? 'nxp-btn-gold' : 'nxp-btn-primary') +
      '" data-action="buy" data-tier="' + esc(tier.id) + '"' + (state.busy ? ' disabled' : '') + '>' +
      esc(label) + ' &middot; ' + esc(tier.priceLabel) + '</button>';
  }

  function planCard(tier) {
    var isCurrent = !!(state.me && state.me.tier === tier.id);
    var cls = 'plan-card' + (tier.id === 'pro' ? ' is-pro' : '') + (tier.id === 'premium' ? ' is-premium' : '') +
      (isCurrent ? ' is-current' : '');
    var perks = Array.isArray(tier.perks) ? tier.perks : [];
    var flag = '';
    if (tier.id === 'premium') flag = '<span class="plan-flag">Best plan</span>';
    else if (isCurrent) flag = '<span class="plan-flag" style="background:#c9a1ff;color:#1b0f2b;box-shadow:none">Your plan</span>';
    var price = tier.price > 0
      ? '<strong>$' + esc(tier.price) + '</strong><span>/ month</span>'
      : '<strong>Free</strong><span>forever</span>';
    var desc = tier.id === 'basic'
      ? 'The free plan. Good for small calls and polls.'
      : (tier.id === 'pro'
        ? 'More call time, extra backgrounds and early access games.'
        : 'The top plan: the most call time and every extra feature.');
    var footNote = '';
    if (tier.id === 'premium' && isCurrent) footNote = '<p class="plan-note">Badge, dashboard, experimental features and upcoming updates are on.</p>';
    if (tier.id === 'pro' && isCurrent) footNote = '<p class="plan-note">Badge, extra backgrounds and early access games are on.</p>';
    if (tier.id === 'premium' && state.me && state.me.tier !== 'premium' && !(state.paymentsReady && state.paymentsReady.premium)) {
      footNote = '<p class="plan-note">Ask an admin to turn this plan on for your account in the meantime.</p>';
    }
    return '<article class="' + cls + '">' + flag +
      '<div class="plan-head"><h2 class="plan-name">' + esc(tier.name) + '</h2>' +
      (tier.badge ? NXM.badgeHtml(tier) : '') + '</div>' +
      '<p class="plan-price">' + price + '</p>' +
      '<p class="plan-desc">' + desc + '</p>' +
      '<ul class="plan-perks">' + perks.map(function (perk) { return '<li>' + esc(perk) + '</li>'; }).join('') + '</ul>' +
      '<div class="plan-foot">' + planButton(tier) + footNote + '</div>' +
      '</article>';
  }

  function renderPlans() {
    var el = byId('nxp-plans');
    if (!el) return;
    if (!state.tiers.length) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML = state.tiers.slice().sort(function (a, b) { return a.rank - b.rank; }).map(planCard).join('');
    var note = byId('nxp-billing-note');
    if (note) {
      var any = !!(state.paymentsReady && state.paymentsReady.any);
      note.hidden = any;
      note.textContent = any ? '' : 'Card payments are not switched on yet. An admin can still turn a plan on for your account.';
    }
  }

  function renderAccount() {
    var el = byId('nxp-account');
    if (!el) return;
    var me = state.me;
    if (!me) {
      if (!state.signedInChecked) {
        el.innerHTML = '<h2>Your plan and call time</h2><p>Checking your sign-in…</p>';
        return;
      }
      el.innerHTML = '<h2>Your plan and call time</h2>' +
        '<p>Sign in to see your plan, your call time this month and the site-wide call time.</p>' +
        '<div class="nxp-actions"><a class="nxp-btn nxp-btn-primary" href="' + loginUrl('/UBG/premium/') + '">Sign in</a></div>';
      return;
    }
    var u = me.usage || {};
    var userPct = percent(u.userSeconds, u.userLimitSeconds);
    var sitePct = percent(u.siteSeconds, u.siteLimitSeconds);
    var statusWarn = (me.status && me.status !== 'active' && me.status !== 'trialing')
      ? '<p class="nxp-note" style="text-align:left;margin:0 0 10px;color:#ffd3d8">Your plan is not active right now (' + esc(me.status) +
        '). Open Manage billing to fix the payment, or ask an admin.</p>'
      : '';
    var siteOver = Number(u.siteSeconds) >= Number(u.siteLimitSeconds);
    var meta = '<div class="usage-meta">';
    meta += '<span>Month: ' + esc(u.month || '') + '</span>';
    if (me.currentPeriodEnd) meta += '<span>·</span><span>Plan ends: ' + esc(fmtDate(me.currentPeriodEnd)) + '</span>';
    if (me.source === 'manual') meta += '<span>·</span><span>Given by an admin</span>';
    if (me.stripeCustomer) meta += '<button type="button" class="nxp-btn nxp-btn-ghost nxp-btn-small" data-action="portal">Manage billing</button>';
    meta += '<button type="button" class="nxp-btn nxp-btn-ghost nxp-btn-small" data-action="refresh">Refresh</button>';
    meta += '</div>';
    el.innerHTML =
      '<div class="nxp-section-head"><h2>Your plan: ' + esc(me.tierName) + (me.badge ? NXM.badgeHtml(me) : '') + '</h2></div>' +
      statusWarn +
      '<div class="nxp-usage-grid">' +
        '<div class="usage-card">' +
          '<div class="usage-top"><strong>Your call time this month</strong><span>' + userPct + '% used</span></div>' +
          '<p class="usage-nums">' + esc(fmtTime(u.userSeconds)) + ' used of ' + esc(fmtTime(u.userLimitSeconds)) + ' · ' +
            esc(fmtTime(u.remainingSeconds)) + ' left</p>' +
          '<div class="usage-bar' + barClass(u.userSeconds, u.userLimitSeconds) + '"><i style="width:' + userPct + '%"></i></div>' +
          '<p class="usage-foot">Only counts while two or more people are in a call.</p>' +
        '</div>' +
        '<div class="usage-card">' +
          '<div class="usage-top"><strong>Site-wide call time this month</strong><span>' + sitePct + '% used</span></div>' +
          '<p class="usage-nums">' + esc(fmtTime(u.siteSeconds)) + ' used of ' + esc(fmtTime(u.siteLimitSeconds)) + ' · ' +
            esc(fmtTime(u.siteRemainingSeconds)) + ' left</p>' +
          '<div class="usage-bar is-site' + barClass(u.siteSeconds, u.siteLimitSeconds) + '"><i style="width:' + sitePct + '%"></i></div>' +
          '<p class="usage-foot">' + (siteOver
            ? 'The site limit is reached. Calls are stopped until next month.'
            : 'When this bar is full, all calls stop until next month.') + '</p>' +
        '</div>' +
      '</div>' + meta;
  }

  function lockedCard(title, text, tierId) {
    var ready = !!(state.paymentsReady && state.paymentsReady[tierId || 'premium']);
    var action = '';
    if (state.me) {
      if (ready) {
        action = '<button type="button" class="nxp-btn nxp-btn-gold nxp-btn-small" data-action="buy" data-tier="' +
          esc(tierId || 'premium') + '">Get ' + (tierId === 'pro' ? 'Null_Pro' : 'Null_Premium') + '</button>';
      } else {
        action = '<a class="nxp-btn nxp-btn-ghost nxp-btn-small" href="#nxp-plans">See plans</a>';
      }
    } else {
      action = '<a class="nxp-btn nxp-btn-ghost nxp-btn-small" href="' + loginUrl('/UBG/premium/') + '">Sign in</a>';
    }
    return '<div class="nxp-locked">' +
      '<div class="nxp-locked-icon" aria-hidden="true">&#9733;</div>' +
      '<div class="nxp-locked-body"><h3>' + esc(title) + '</h3><p>' + esc(text) + '</p>' + action + '</div>' +
      '</div>';
  }

  function renderExclusive() {
    var el = byId('nxp-exclusive');
    if (!el) return;
    var me = state.me;
    if (me && me.perks && me.perks.dashboard) {
      var u = me.usage || {};
      el.innerHTML =
        '<div class="nxp-section-head"><h2>Exclusive Null_Premium dashboard' + NXM.badgeHtml(me) + '</h2></div>' +
        '<p>This dashboard is only for Null_Premium members.</p>' +
        '<div class="dash-grid">' +
          '<div class="dash-tile"><small>Call time left</small><strong>' + esc(fmtTime(u.remainingSeconds)) + '</strong><span>of ' + esc(fmtTime(u.userLimitSeconds)) + ' this month</span></div>' +
          '<div class="dash-tile"><small>Vote power</small><strong>' + esc((me.limits && me.limits.pollVotes) || 3) + ' votes</strong><span>on every poll</span></div>' +
          '<div class="dash-tile"><small>Site call time left</small><strong>' + esc(fmtTime(u.siteRemainingSeconds)) + '</strong><span>the site stops calls when this is 0</span></div>' +
          '<div class="dash-tile"><small>Extra backgrounds</small><strong>All unlocked</strong><span>Pro and Premium packs</span></div>' +
          '<div class="dash-tile"><small>Upcoming updates</small><strong>On</strong><span>see what is coming next</span></div>' +
          '<div class="dash-tile"><small>Experimental features</small><strong>On</strong><span>try new site features first</span></div>' +
        '</div>' +
        '<div class="nxp-actions">' +
          '<a class="nxp-btn nxp-btn-primary" href="/UBG/polls/">Open polls</a>' +
          '<a class="nxp-btn nxp-btn-ghost" href="/UBG/Settings/settings.html">Change background</a>' +
          '<button type="button" class="nxp-btn nxp-btn-ghost" data-action="refresh">Refresh dashboard</button>' +
        '</div>';
      return;
    }
    var title = 'Exclusive Null_Premium dashboard';
    var text = 'Null_Premium members get a dashboard with plan stats, vote power, upcoming updates and the experimental feature switch.';
    if (me && me.tier === 'pro') text = 'You have Null_Pro. Upgrade to Null_Premium to open the exclusive dashboard, upcoming updates and experimental features.';
    el.innerHTML = '<div class="nxp-section-head"><h2>Exclusive dashboard</h2></div>' + lockedCard(title, text, 'premium');
  }

  function renderUpcoming() {
    var el = byId('nxp-upcoming');
    if (!el) return;
    var me = state.me;
    if (!(me && me.perks && me.perks.upcoming)) {
      var text = 'Null_Premium members get early updates on upcoming changes to the site.';
      if (!me) text = 'Sign in with Null_Premium to see what is coming next.';
      else if (me.tier === 'pro') text = 'You have Null_Pro. Upgrade to Null_Premium to see updates on upcoming changes.';
      el.innerHTML = '<div class="nxp-section-head"><h2>Upcoming changes</h2></div>' + lockedCard('Updates on upcoming changes', text, 'premium');
      return;
    }
    var body = '';
    if (!state.upcomingLoaded) {
      body = '<p>Loading upcoming changes…</p>';
    } else if (!state.upcoming.length) {
      body = '<p>No upcoming changes are listed right now. Check back soon.</p>';
    } else {
      body = '<ul class="upcoming-list">' + state.upcoming.map(function (item) {
        return '<li class="upcoming-item">' +
          '<span class="upcoming-date">' + esc(item.date || 'Soon') + '</span>' +
          '<span class="upcoming-copy"><strong>' + esc(item.title || 'Update') +
            (item.status ? '<span class="upcoming-status">' + esc(item.status) + '</span>' : '') + '</strong>' +
            (item.text ? '<span>' + esc(item.text) + '</span>' : '') + '</span>' +
          '</li>';
      }).join('') + '</ul>';
      if (state.upcomingUpdated) body += '<p class="usage-foot" style="margin-top:10px">Last updated: ' + esc(state.upcomingUpdated) + '</p>';
    }
    el.innerHTML = '<div class="nxp-section-head"><h2>Upcoming changes' + NXM.badgeHtml(me) + '</h2></div>' +
      '<p>These updates are on the way. Null_Premium sees them first.</p>' + body;
  }

  function renderEarly() {
    var el = byId('nxp-early');
    if (!el) return;
    var games = state.early.length ? state.early : (NXM.earlyGames ? NXM.earlyGames() : []);
    var me = state.me;
    var has = !!(me && me.perks && me.perks.earlyAccess);
    var chips = games.length
      ? '<div class="chip-row">' + games.map(function (g) {
          return '<span class="chip">' + esc(g.title) + (has ? '<small>Open for you</small>' : '<small>Locked</small>') + '</span>';
        }).join('') + '</div>'
      : '<p>No early access games are listed yet.</p>';
    var line = has
      ? 'Your plan includes early access to these games. Open them from the games list like any other game.'
      : 'These games open first for Null_Pro and Null_Premium members. Other plans get them later.';
    el.innerHTML = '<div class="nxp-section-head"><h2>Early access games</h2></div><p>' + line + '</p>' + chips;
  }

  function renderExperimental() {
    var el = byId('nxp-experimental');
    if (!el) return;
    var me = state.me;
    var allowed = !!(me && me.perks && me.perks.experimental);
    var on = allowed && NXM.glowOn();
    var note = allowed
      ? 'Glow accents is on for your account. Turn it on or off whenever you like.'
      : (me && me.tier === 'pro'
        ? 'Experimental features come with Null_Premium. Upgrade to try them.'
        : (me ? 'Experimental features come with Null_Premium.' : 'Sign in with Null_Premium to try experimental features.'));
    el.innerHTML =
      '<div class="nxp-section-head"><h2>Experimental features</h2></div>' +
      '<p>These features are still being tested and may change.</p>' +
      '<div class="toggle-row">' +
        '<input type="checkbox" id="nxp-glow" ' + (on ? 'checked ' : '') + (allowed ? '' : 'disabled ') +
          'aria-describedby="nxp-glow-desc">' +
        '<label class="toggle-copy" for="nxp-glow"><strong>Glow accents</strong>' +
          '<span id="nxp-glow-desc">Adds a soft glow to buttons, badges and text across the site.</span>' +
          '<span class="toggle-state">' + (allowed ? (on ? 'On' : 'Off') : esc(note)) + '</span>' +
        '</label>' +
      '</div>' +
      (!allowed ? '<div class="nxp-actions">' + (me
        ? '<a class="nxp-btn nxp-btn-gold nxp-btn-small" href="#nxp-plans">See plans</a>'
        : '<a class="nxp-btn nxp-btn-ghost nxp-btn-small" href="' + loginUrl('/UBG/premium/') + '">Sign in</a>') + '</div>' : '');
  }

  function renderAll() {
    renderStatus();
    renderPlans();
    renderAccount();
    renderExclusive();
    renderUpcoming();
    renderEarly();
    renderExperimental();
  }

  function loadUpcoming() {
    fetch('/UBG/premium/upcoming.json', { cache: 'no-store' }).then(function (res) {
      return res.ok ? res.json() : null;
    }).then(function (data) {
      state.upcoming = (data && Array.isArray(data.items)) ? data.items : [];
      state.upcomingUpdated = (data && data.updated) ? String(data.updated) : '';
    }).catch(function () {
      state.upcoming = [];
    }).then(function () {
      state.upcomingLoaded = true;
      renderUpcoming();
    });
  }

  function reloadMe(showNoticeOnFail) {
    return NXM.loadMe(true).then(function (me) {
      state.me = me;
      state.signedInChecked = true;
      if (me && me.paymentsReady) state.paymentsReady = me.paymentsReady;
      renderAll();
      if (showNoticeOnFail && !me && NXM.getToken()) {
        setNotice('Could not load your plan. Refresh the page to try again.', 'error');
      }
      return me;
    });
  }

  function buy(tierId) {
    if (state.busy) return;
    state.busy = true;
    setNotice('Opening secure checkout…', '');
    renderPlans();
    postJson('/stripe/checkout', { tier: tierId }).then(function (res) {
      if (res.ok && res.data && res.data.url) {
        window.location.href = res.data.url;
        return;
      }
      state.busy = false;
      var msg = (res.data && res.data.message) || 'Checkout could not start. Try again in a minute.';
      setNotice(msg, 'error');
      renderPlans();
    }).catch(function () {
      state.busy = false;
      setNotice('Checkout could not start. Check your internet, then try again.', 'error');
      renderPlans();
    });
  }

  function openPortal() {
    if (state.busy) return;
    state.busy = true;
    setNotice('Opening billing…', '');
    postJson('/stripe/portal', {}).then(function (res) {
      if (res.ok && res.data && res.data.url) {
        window.location.href = res.data.url;
        return;
      }
      state.busy = false;
      setNotice((res.data && res.data.message) || 'Billing could not open. Try again in a minute.', 'error');
    }).catch(function () {
      state.busy = false;
      setNotice('Billing could not open. Check your internet, then try again.', 'error');
    });
  }

  document.addEventListener('click', function (ev) {
    var target = ev.target;
    var btn = target && target.closest ? target.closest('[data-action]') : null;
    if (!btn) return;
    var action = btn.getAttribute('data-action');
    if (action === 'buy') {
      ev.preventDefault();
      buy(btn.getAttribute('data-tier'));
    } else if (action === 'portal') {
      ev.preventDefault();
      openPortal();
    } else if (action === 'refresh') {
      ev.preventDefault();
      reloadMe(true);
    }
  });

  document.addEventListener('change', function (ev) {
    if (!ev.target || ev.target.id !== 'nxp-glow') return;
    var want = !!ev.target.checked;
    var ok = NXM.setGlow(want);
    if (!ok) ev.target.checked = false;
    renderExperimental();
  });

  // First paint with whatever is already cached, then load fresh data.
  state.me = NXM.me();
  state.signedInChecked = state.meLoaded ? NXM.meLoaded() : false;
  NXM.loadEarly().then(function (games) {
    state.early = games || [];
    renderEarly();
  });

  var params = new URLSearchParams(window.location.search);
  if (params.get('checkout') === 'success') {
    state.notice = 'Thanks! Your payment went through. Your new plan can take a few seconds to show here.';
    state.noticeKind = 'good';
  } else if (params.get('checkout') === 'cancel') {
    state.notice = 'Checkout was canceled. Nothing was charged.';
    state.noticeKind = '';
  }

  renderAll();

  fetch(API + '/tiers', { cache: 'no-store' }).then(function (res) {
    return res.ok ? res.json() : null;
  }).then(function (data) {
    if (!data || !data.success) throw new Error('tiers');
    state.tiers = Array.isArray(data.tiers) ? data.tiers : [];
    state.paymentsReady = data.paymentsReady || state.paymentsReady;
    state.siteLimitSeconds = data.siteLimitSeconds || state.siteLimitSeconds;
    renderPlans();
    return NXM.loadMe(true);
  }).then(function (me) {
    state.me = me;
    state.signedInChecked = true;
    if (me && me.paymentsReady) state.paymentsReady = me.paymentsReady;
    renderAll();
    if (params.get('checkout') === 'success' && NXM.getToken()) {
      // Stripe can take a moment to call the site back. Check a few times.
      var tries = 0;
      var beforeTier = me ? me.tier : '';
      var timer = setInterval(function () {
        tries += 1;
        NXM.loadMe(true).then(function (fresh) {
          state.me = fresh;
          renderAll();
          if ((fresh && fresh.tier !== beforeTier && fresh.tier !== 'basic') || tries >= 5) clearInterval(timer);
        });
      }, 3000);
    }
  }).catch(function () {
    if (!state.tiers.length) {
      setNotice('Could not load plans. Check your internet, then refresh the page.', 'error');
    }
  });

  loadUpcoming();
})();
