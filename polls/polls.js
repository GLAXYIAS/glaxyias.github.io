/* NULL Grades polls page. One vote per account per poll. The weight of a vote
   comes from the account plan: Null_Basic 1, Null_Pro 2, Null_Premium 3. */
(function () {
  'use strict';

  var NXM = window.NXMembers;
  if (!NXM) return;
  var API = NXM.API;
  var SUPABASE_POLL_API = 'https://sczkzwfcpmngwglbydmu.supabase.co/functions/v1/nx-poll';
  var esc = NXM.esc;
  var remotePoll = null;

  var state = { polls: [], me: null, signedIn: false, loading: true, busy: false, voteVersion: 0 };

  function byId(id) { return document.getElementById(id); }

  function loginUrl() {
    return '/UBG/Login/login.html?next=' + encodeURIComponent('/UBG/polls/');
  }

  function showMessage(text) {
    var el = byId('nxq-message');
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
  }

  function renderWho() {
    var el = byId('nxq-who');
    if (!el) return;
    if (state.loading && !state.polls.length) {
      el.innerHTML = '<span>Loading polls…</span>';
      return;
    }
    if (!NXM.getToken()) {
      el.innerHTML = '<span>You are not signed in. ' + esc('Sign in to vote.') + '</span>' +
        '<a href="' + loginUrl() + '">Sign in</a>';
      return;
    }
    if (!state.me) {
      el.innerHTML = '<span>Your sign-in has ended.</span><a href="' + loginUrl() + '">Sign in again</a>';
      return;
    }
    var votes = Number(state.me.pollVotes) || 1;
    el.innerHTML = '<span>Signed in as <strong>' + esc(state.me.username) + '</strong> · ' + esc(state.me.tierName) +
      (state.me.badge ? NXM.badgeHtml(state.me) : '') + ' · your vote counts as <strong>' + esc(votes) +
      (votes === 1 ? ' vote</strong>.' : ' votes</strong>.') + '</span>';
  }

  function pollHtml(poll) {
    var total = Number(poll.totalVotes) || 0;
    var myVote = poll.myVote ? Number(poll.myVote.option) : -1;
    var options = Array.isArray(poll.options) ? poll.options : [];
    // Round to whole percents so the options add up to exactly 100%.
    var exact = options.map(function (opt) {
      var votes = Number(opt.votes) || 0;
      return total > 0 ? (votes / total) * 100 : 0;
    });
    var pcts = exact.map(function (value) { return Math.floor(value); });
    var left = total > 0 ? 100 - pcts.reduce(function (sum, value) { return sum + value; }, 0) : 0;
    var order = exact.map(function (value, pos) {
      return { pos: pos, frac: value - Math.floor(value) };
    }).sort(function (a, b) { return b.frac - a.frac || a.pos - b.pos; });
    for (var i = 0; i < left && i < order.length; i++) pcts[order[i].pos] += 1;
    var rows = options.map(function (opt, pos) {
      var votes = Number(opt.votes) || 0;
      var pct = pcts[pos] || 0;
      var mine = myVote === Number(opt.index);
      return '<button type="button" class="nxq-option' + (mine ? ' is-mine' : '') + '" data-poll="' + esc(poll.id) +
        '" data-option="' + esc(opt.index) + '" aria-pressed="' + (mine ? 'true' : 'false') + '">' +
        '<span class="nxq-option-head"><span class="nxq-option-text">' + esc(opt.text) + '</span>' +
        '<span class="nxq-option-count">' + esc(votes) + (votes === 1 ? ' vote' : ' votes') + ' · ' + esc(pct) + '%</span></span>' +
        '<span class="nxq-bar"><span class="nxq-bar-fill" style="width:' + pct + '%"></span></span>' +
        '</button>';
    }).join('');
    var mineText = '';
    if (poll.myVote) {
      mineText = 'Your vote counts as ' + esc(Number(poll.myVote.weight) || 1) +
        (Number(poll.myVote.weight) === 1 ? ' vote' : ' votes') + '. Pick another option to change your vote.';
    } else if (state.me) {
      mineText = 'Pick one option. You can change your vote at any time.';
    } else {
      mineText = 'Sign in to vote.';
    }
    var note = poll.description ? '<p class="nxq-poll-note">' + esc(poll.description) + '</p>' : '';
    var headingId = 'nxq-q-' + String(poll.id);
    return '<article class="nxq-poll" data-poll-id="' + esc(poll.id) + '" aria-labelledby="' + esc(headingId) + '">' +
      note +
      '<h2 id="' + esc(headingId) + '">' + esc(poll.question) + '</h2>' +
      '<p class="nxq-meta">' + esc(total) + (total === 1 ? ' total vote' : ' total votes') + '</p>' +
      '<div class="nxq-options">' + rows + '</div>' +
      '<p class="nxq-mine">' + mineText + '</p>' +
      '</article>';
  }

  function renderPolls() {
    var el = byId('nxq-list');
    if (!el) return;
    if (state.loading && !state.polls.length) {
      el.innerHTML = '';
      return;
    }
    if (!state.polls.length) {
      el.innerHTML = '<div class="nxq-empty">No polls are open right now. Check back soon.</div>';
      return;
    }
    el.innerHTML = state.polls.map(pollHtml).join('');
  }

  function renderAll() {
    renderWho();
    renderPolls();
  }

  function applyData(data) {
    if (!data || !Array.isArray(data.polls)) return;
    var next = data.polls.slice();
    if (remotePoll) {
      var updated = null;
      for (var i = 0; i < next.length; i++) {
        if (String(next[i].id) === String(remotePoll.id)) { updated = next[i]; break; }
      }
      if (updated) remotePoll = updated;
      else next = [remotePoll].concat(next);
    }
    state.polls = next;
    state.me = data.me || null;
  }

  function applyRemotePoll(poll) {
    if (!poll || poll.id === undefined || poll.id === null) return;
    remotePoll = poll;
    var others = state.polls.filter(function (p) { return String(p.id) !== String(poll.id); });
    state.polls = [poll].concat(others);
  }

  function fetchRemotePoll(headers, version, attempt) {
    return fetch(SUPABASE_POLL_API, { headers: headers, cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).then(function (data) {
      if (state.voteVersion !== version) return;
      if (!data || !data.success || !data.poll || data.poll.id === undefined || data.poll.id === null) return;
      applyRemotePoll(data.poll);
      renderPolls();
    }).catch(function () {
      if (attempt >= 1 || state.voteVersion !== version) return;
      return new Promise(function (resolve) { setTimeout(resolve, 1500); }).then(function () {
        return fetchRemotePoll(headers, version, attempt + 1);
      });
    });
  }

  function loadPolls() {
    var headers = {};
    if (NXM.getToken()) headers['Authorization'] = 'Bearer ' + NXM.getToken();
    var version = state.voteVersion;
    // Load the ads poll straight from Supabase too, so it still appears when
    // the main polls request is slow to ask Supabase.
    fetchRemotePoll(headers, version, 0);
    return fetch(API + '/polls', { headers: headers, cache: 'no-store' }).then(function (res) {
      return res.ok ? res.json() : null;
    }).then(function (data) {
      if (data && data.success) {
        state.polls = Array.isArray(data.polls) ? data.polls.slice() : [];
        state.me = data.me || null;
        if (remotePoll && !state.polls.some(function (p) { return String(p.id) === String(remotePoll.id); })) {
          state.polls = [remotePoll].concat(state.polls);
        }
      }
      state.loading = false;
      renderAll();
    }).catch(function () {
      state.loading = false;
      renderAll();
      showMessage('Could not load polls. Check your internet, then refresh the page.');
    });
  }

  function vote(pollId, option) {
    if (state.busy) return;
    if (!NXM.getToken()) {
      window.location.href = loginUrl();
      return;
    }
    state.busy = true;
    showMessage('');
    fetch(API + '/polls/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + NXM.getToken() },
      body: JSON.stringify({ pollId: Number(pollId), option: Number(option) })
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { ok: res.ok, status: res.status, data: data };
      });
    }).then(function (res) {
      state.busy = false;
      if (res.status === 401) {
        showMessage('Your sign-in has ended. Sign in again to vote.');
        renderWho();
        return;
      }
      if (!res.ok || !res.data || !res.data.success) {
        showMessage((res.data && res.data.error) || 'Your vote could not be saved. Try again in a minute.');
        return;
      }
      state.voteVersion += 1;
      applyData(res.data);
      renderAll();
      var weight = Number(res.data.weight) || 1;
      showMessage('');
      if (NXM && NXM.showNotice) {
        NXM.showNotice('Vote saved. Your vote counts as ' + esc(weight) + (weight === 1 ? ' vote.' : ' votes.'));
      }
    }).catch(function () {
      state.busy = false;
      showMessage('Your vote could not be saved. Check your internet, then try again.');
    });
  }

  document.addEventListener('click', function (ev) {
    var target = ev.target;
    var btn = target && target.closest ? target.closest('.nxq-option') : null;
    if (!btn) return;
    ev.preventDefault();
    vote(btn.getAttribute('data-poll'), btn.getAttribute('data-option'));
  });

  state.signedIn = !!NXM.getToken();
  renderAll();
  loadPolls();
})();
