/*
 * NULL Grades — games inside the chat.
 *
 * Two friends who already have a private chat open get a "Play a game" button
 * in that chat. Picking a game opens a small board above the messages, and the
 * chat composer keeps working underneath it. Moves travel over a tiny free
 * Cloudflare room relay (two players per room); nothing is added to the private
 * messages, so no fake notifications or hidden chat rows are created.
 */
(function () {
  'use strict';

  var DEFAULT_SERVER = 'wss://nx-game-room.jlsniperelite4.workers.dev';
  var SERVER = (typeof window.NX_GAME_SERVER === 'string' && window.NX_GAME_SERVER)
    ? window.NX_GAME_SERVER
    : DEFAULT_SERVER;
  var ROOM_PREFIX = 'g';
  var RECONNECT_MS = 1500;
  var MAX_ROUNDS = 5;

  var WORDS = [
    'planet', 'garden', 'silver', 'pocket', 'winter', 'rocket', 'orange', 'castle',
    'dragon', 'forest', 'island', 'jungle', 'kitten', 'ladder', 'magnet', 'marble',
    'monkey', 'needle', 'ocean', 'pencil', 'pirate', 'puzzle', 'rabbit', 'saddle',
    'school', 'shadow', 'shrimp', 'soccer', 'spider', 'spring', 'statue', 'stream',
    'sunset', 'temple', 'ticket', 'turtle', 'valley', 'velvet', 'waffle', 'wizard',
    'yellow', 'zebra', 'banana', 'basket', 'bottle', 'bridge', 'button', 'cactus',
    'camera', 'candle', 'carpet', 'cherry', 'church', 'circle', 'cloud', 'coffee',
    'cookie', 'copper', 'cotton', 'crayon', 'crown', 'crystal', 'daisy', 'desert',
    'dinner', 'doctor', 'dolphin', 'donkey', 'eagle', 'engine', 'fabric', 'falcon',
    'father', 'feather', 'finger', 'flower', 'friend', 'gadget', 'giraffe', 'globe',
    'grapes', 'guitar', 'hammer', 'harbor', 'helmet', 'honey', 'hunter', 'jacket',
    'jumper', 'kettle', 'laptop', 'lemon', 'lizard', 'mango', 'market', 'meadow',
    'mirror', 'mitten', 'napkin', 'nickel', 'nutmeg', 'office', 'onion', 'orchid',
    'ostrich', 'palace', 'parrot', 'peanut', 'pepper', 'pillow', 'plum', 'potato',
    'prince', 'pumpkin', 'quartz', 'radish', 'ribbon', 'river', 'robin', 'safety',
    'salad', 'salmon', 'sandal', 'scooter', 'shark', 'sheep', 'shelf', 'silent',
    'singer', 'sister', 'skate', 'slipper', 'smile', 'snowman', 'socket', 'soldier',
    'sparrow', 'sponge', 'squash', 'squirrel', 'stamp', 'stone', 'straw', 'summer',
    'sunflower', 'sweater', 'switch', 'table', 'teapot', 'tiger', 'tomato', 'towel',
    'tractor', 'travel', 'trophy', 'tunnel', 'turkey', 'umbrella', 'unicorn', 'vacuum',
    'vanilla', 'violin', 'volcano', 'walnut', 'wallet', 'water', 'whale', 'wheat',
    'window', 'wonder', 'yogurt', 'zombie'
  ];

  var GAME_META = {
    ttt: { name: 'Tic-Tac-Toe', blurb: 'Three in a row wins' },
    scramble: { name: 'Word Scramble', blurb: '5 rounds · unscramble the word' },
    rps: { name: 'Rock, Paper, Scissors', blurb: 'First to 3 wins' }
  };

  var state = {
    ws: null,
    wsReady: false,
    connecting: false,
    retryTimer: null,
    peers: 0,
    roomKey: '',
    myName: '',
    myHandle: '',
    friendName: '',
    friendHandle: '',
    session: null,
    isHost: false,
    blocked: false,
    dockOpen: false,
    gameTimer: null,
    toastTimer: null,
    draft: '',
    lastContext: '',
    uiTimer: null,
    lastError: ''
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function handleFor(name) {
    return '@' + String(name || '').trim().toLowerCase().replace(/\s+/g, '_');
  }

  function hashText(text) {
    var h = 2166136261 >>> 0;
    var s = String(text);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function uid() {
    var rand = Math.random().toString(36).slice(2, 7);
    return Date.now().toString(36) + '-' + rand;
  }

  function now() {
    return Date.now();
  }

  // ---------------------------------------------------------------- styles

  function ensureStyles() {
    if (byId('nx-games-style')) return;
    var style = document.createElement('style');
    style.id = 'nx-games-style';
    style.textContent = [
      '#pm-thread-header { display: flex; align-items: center; justify-content: space-between; gap: 10px; }',
      '#pm-thread-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.nxg-play { display: inline-flex; align-items: center; gap: 6px; flex: 0 0 auto; width: auto; padding: 7px 12px; border-radius: 8px; border: 1px solid var(--border-soft); background: #2a1f1a; color: #fff; font-size: 12px; font-weight: 700; cursor: pointer; }',
      '.nxg-play:hover { border-color: var(--accent); }',
      '.nxg-play.has-live { background: var(--accent); border-color: var(--accent); color: var(--bg-dark); }',
      '.nxg-play.hidden { display: none; }',
      '.nxg-play .dot { width: 7px; height: 7px; border-radius: 50%; background: #22c55e; display: none; }',
      '.nxg-play.has-live .dot { display: inline-block; }',
      '.nxg-dock { flex: 0 0 auto; min-width: 0; max-height: min(52vh, 390px); overflow-y: auto; background: linear-gradient(180deg, rgba(255,255,255,.03), transparent), var(--bg-panel); border-bottom: 1px solid var(--accent-border); padding: 12px 16px 14px; }',
      '#pms-view .pm-thread-panel { min-width: 0; }',
      '.nxg-body { min-width: 0; }',
      '.nxg-dock.hidden { display: none; }',
      '.nxg-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; flex-wrap: wrap; }',
      '.nxg-head > div:first-child { min-width: 0; }',
      '.nxg-eyebrow { display: block; font-size: 10px; letter-spacing: .12em; text-transform: uppercase; color: var(--text-muted); margin-bottom: 2px; }',
      '.nxg-title { font-size: 15px; color: var(--accent); font-weight: 800; }',
      '.nxg-head-actions { display: flex; align-items: center; gap: 8px; min-width: 0; flex-wrap: wrap; justify-content: flex-end; }',
      '.nxg-chat-btn { display: none; }',
      '.nxg-live { font-size: 11px; color: var(--text-muted); display: inline-flex; align-items: center; gap: 5px; min-width: 0; }',
      '#nxg-live-text { display: inline-block; max-width: 46vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.nxg-live .dot { width: 7px; height: 7px; border-radius: 50%; background: #22c55e; }',
      '.nxg-live.off .dot { background: #ff6b6b; }',
      '.nxg-x { width: auto; border: 0; background: transparent; color: var(--text-muted); font-size: 16px; cursor: pointer; padding: 2px 4px; }',
      '.nxg-x:hover { color: #fff; }',
      '.nxg-body { margin-top: 10px; }',
      '.nxg-hint { margin: 0; color: var(--text-muted); font-size: 12px; line-height: 1.45; }',
      '.nxg-games { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 10px; }',
      '.nxg-game { text-align: left; padding: 10px 12px; border: 1px solid var(--border-soft); border-radius: 10px; background: #150f0d; color: var(--text); cursor: pointer; width: auto; }',
      '.nxg-game:hover { border-color: var(--accent); }',
      '.nxg-game b { display: block; font-size: 13px; margin-bottom: 2px; }',
      '.nxg-game span { color: var(--text-muted); font-size: 11px; line-height: 1.3; display: block; }',
      '.nxg-note { margin: 10px 0 0; color: var(--text-muted); font-size: 11px; line-height: 1.4; }',
      '.nxg-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }',
      '.nxg-status { margin: 0; font-size: 13px; color: var(--text); min-height: 18px; }',
      '.nxg-status b { color: var(--accent); }',
      '.nxg-scores { display: flex; gap: 6px; flex-wrap: wrap; }',
      '.nxg-score { font-size: 11px; color: var(--text-muted); border: 1px solid var(--border-soft); border-radius: 999px; padding: 3px 8px; }',
      '.nxg-score b { color: var(--accent); }',
      '.nxg-btn { width: auto; background: #2a1f1a; color: #fff; border: 1px solid var(--border-soft); border-radius: 8px; padding: 8px 12px; font-size: 12px; cursor: pointer; }',
      '.nxg-btn:hover { border-color: var(--accent); }',
      '.nxg-btn.primary { background: var(--accent); color: var(--bg-dark); border-color: var(--accent); font-weight: 800; }',
      '.nxg-btn:disabled { opacity: .45; cursor: default; }',
      '.nxg-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }',
      '.nxg-board { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; width: min(252px, 100%); max-width: 252px; margin: 10px auto 0; }',
      '.nxg-cell { aspect-ratio: 1; width: 100%; min-width: 0; border: 1px solid var(--border-soft); border-radius: 10px; background: #150f0d; color: #fff; font-size: clamp(26px, 6vw, 40px); font-weight: 900; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; }',
      '.nxg-cell:hover { border-color: var(--accent); }',
      '.nxg-cell:disabled { cursor: default; opacity: .9; }',
      '.nxg-cell.x { color: var(--accent); }',
      '.nxg-cell.o { color: #9ec5ff; }',
      '.nxg-cell.win { border-color: #22c55e; box-shadow: 0 0 0 1px #22c55e inset; }',
      '.nxg-scramble-word { font-size: clamp(24px, 5vw, 34px); letter-spacing: .14em; text-transform: uppercase; font-weight: 900; color: var(--accent); text-align: center; margin: 10px 0 4px; word-break: break-all; }',
      '.nxg-form { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; }',
      '.nxg-form input { flex: 1 1 180px; min-width: 130px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--border-soft); background: #120d0b; color: var(--text); font-size: 15px; }',
      '.nxg-form input:focus { outline: 2px solid var(--accent-soft); }',
      '.nxg-picks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 10px; }',
      '.nxg-pick { padding: 12px 6px; border-radius: 10px; border: 1px solid var(--border-soft); background: #150f0d; color: #fff; cursor: pointer; font-size: 13px; }',
      '.nxg-pick:hover { border-color: var(--accent); }',
      '.nxg-pick.on { background: var(--accent); color: var(--bg-dark); border-color: var(--accent); font-weight: 800; }',
      '.nxg-pick:disabled { opacity: .55; cursor: default; }',
      '.nxg-result { font-weight: 800; color: var(--accent); }',
      '.nxg-wait-help { display: block; margin-top: 4px; color: var(--text-muted); font-size: 11px; font-weight: 400; line-height: 1.4; }',
      '@keyframes nxg-shake { 10%, 90% { transform: translateX(-1px); } 20%, 80% { transform: translateX(2px); } 30%, 50%, 70% { transform: translateX(-4px); } 40%, 60% { transform: translateX(4px); } }',
      '.nxg-shake { animation: nxg-shake .4s ease; border-color: #ff6b6b !important; }',
      '.nxg-toast { position: fixed; right: 18px; bottom: 18px; z-index: 255000; display: flex; align-items: center; gap: 12px; background: #1b1310; border: 1px solid var(--accent); border-radius: 12px; padding: 12px 14px; box-shadow: 0 12px 40px rgba(0,0,0,.55); color: var(--text); font-size: 13px; max-width: min(360px, 92vw); }',
      '.nxg-toast button { width: auto; background: var(--accent); color: var(--bg-dark); border: 0; border-radius: 7px; padding: 7px 12px; font-size: 12px; font-weight: 800; cursor: pointer; }',
      '.nxg-toast .nxg-toast-x { background: transparent; color: var(--text-muted); font-weight: 400; padding: 4px 6px; }',
      '@media (max-width: 640px) { .nxg-games { grid-template-columns: 1fr; } .nxg-board { width: 100%; max-width: 250px; } .nxg-pick { font-size: 12px; padding: 10px 4px; } .nxg-dock { position: static; max-height: 42vh; margin: 0 0 10px; border: 1px solid var(--accent-border); border-radius: 12px; overflow-x: hidden; } .nxg-chat-btn { display: inline-flex; padding: 6px 10px; font-size: 12px; } }'
    ].join('\n');
    document.head.appendChild(style);
  }

  // ---------------------------------------------------------------- DOM

  function ensureUi() {
    ensureStyles();
    var header = byId('pm-thread-header');
    if (!header) return;
    var button = byId('nxg-play-btn');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.id = 'nxg-play-btn';
      button.className = 'nxg-play';
      button.innerHTML = '<span class="dot" aria-hidden="true"></span><span id="nxg-play-label">Play a game</span>';
      button.addEventListener('click', function () {
        if (state.blocked) {
          state.blocked = false;
          toggleDock(true);
          connect();
          render();
          return;
        }
        if (!state.session) {
          toggleDock(true);
        } else {
          toggleDock(!state.dockOpen);
        }
      });
      header.appendChild(button);
    }

    var dock = byId('nxg-dock');
    if (!dock) {
      dock = document.createElement('div');
      dock.id = 'nxg-dock';
      dock.className = 'nxg-dock hidden';
      dock.setAttribute('aria-live', 'polite');
      dock.innerHTML = [
        '<div class="nxg-head">',
        '  <div><span class="nxg-eyebrow">Play together</span><span class="nxg-title" id="nxg-title">Games</span></div>',
        '  <div class="nxg-head-actions"><span class="nxg-live" id="nxg-live"><span class="dot"></span><span id="nxg-live-text">Connecting…</span></span><button type="button" class="nxg-btn nxg-chat-btn" data-nxg-chat="1">Chat</button><button type="button" class="nxg-x" id="nxg-dock-close" aria-label="Hide games">✕</button></div>',
        '</div>',
        '<div class="nxg-body" id="nxg-body"></div>'
      ].join('');
      header.parentNode.insertBefore(dock, header.nextSibling);
      byId('nxg-dock-close').addEventListener('click', function () { toggleDock(false); });
      dock.addEventListener('click', onDockClick);
      var form = byId('nxg-body');
      form.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && e.target && e.target.id === 'nxg-guess') {
          e.preventDefault();
          submitGuess();
        }
      });
    }
    updateHeaderButton();
  }

  function toggleDock(open) {
    state.dockOpen = !!open;
    ensureUi();
    var dock = byId('nxg-dock');
    if (dock) dock.classList.toggle('hidden', !state.dockOpen);
    if (state.dockOpen) {
      state.blocked = false;
      if (!state.wsReady) connect();
      render();
    }
    updateHeaderButton();
  }

  function updateHeaderButton() {
    var button = byId('nxg-play-btn');
    var label = byId('nxg-play-label');
    if (!button || !label) return;
    var live = !!(state.session || (state.dockOpen && state.wsReady));
    button.classList.toggle('has-live', live);
    if (state.session) {
      var meta = GAME_META[state.session.game];
      label.textContent = state.dockOpen ? 'Hide game' : (meta ? meta.name : 'Game');
    } else {
      label.textContent = 'Play a game';
    }
  }

  function renderLive() {
    var live = byId('nxg-live');
    var text = byId('nxg-live-text');
    if (!live || !text) return;
    var friend = state.friendName || 'your friend';
    if (state.wsReady && state.peers >= 2) {
      live.classList.remove('off');
      text.textContent = friend + ' is here';
    } else if (state.wsReady) {
      live.classList.remove('off');
      text.textContent = 'Waiting for ' + friend;
    } else if (state.connecting) {
      live.classList.remove('off');
      text.textContent = 'Connecting…';
    } else {
      live.classList.add('off');
      text.textContent = state.lastError || 'Not connected';
    }
  }

  function render() {
    ensureUi();
    var body = byId('nxg-body');
    if (!body) return;
    var title = byId('nxg-title');
    if (title) {
      title.textContent = state.session
        ? (GAME_META[state.session.game] || {}).name || 'Game'
        : 'Games';
    }
    renderLive();
    if (state.session) {
      body.innerHTML = renderGame(state.session);
    } else {
      body.innerHTML = renderPicker();
    }
    updateHeaderButton();
  }

  function renderPicker() {
    var friend = esc(state.friendName || 'your friend');
    return [
      '<p class="nxg-hint">Pick a game with <b>' + friend + '</b>. The board opens right here, and you can keep texting underneath while you play.</p>',
      '<div class="nxg-games">',
      ['ttt', 'scramble', 'rps'].map(function (key) {
        var meta = GAME_META[key];
        return '<button type="button" class="nxg-game" data-nxg-game="' + key + '"><b>' + meta.name + '</b><span>' + meta.blurb + '</span></button>';
      }).join(''),
      '</div>',
      '<p class="nxg-note">' + (state.wsReady ? 'Ready. The game starts as soon as you pick one.' : 'Connecting to your friend… the game starts as soon as you pick one.') + '</p>'
    ].join('');
  }

  function scoreChips(session) {
    var mine = state.isHost ? session.scores.host : session.scores.guest;
    var theirs = state.isHost ? session.scores.guest : session.scores.host;
    var friend = esc(state.friendName || 'Friend');
    return '<div class="nxg-scores"><span class="nxg-score">You <b>' + (Number(mine) || 0) + '</b></span><span class="nxg-score">' + friend + ' <b>' + (Number(theirs) || 0) + '</b></span></div>';
  }

  function statusLine(text) {
    return '<p class="nxg-status">' + text + '</p>';
  }

  function waitingText() {
    var friend = esc(state.friendName || 'your friend');
    if (!state.wsReady) return 'Connecting…';
    if (state.peers < 2) return 'Waiting for <b>' + friend + '</b> to open this chat…<span class="nxg-wait-help">Ask them to open this chat. If they already left, press Leave game.</span>';
    return '';
  }

  function renderGame(session) {
    if (session.game === 'ttt') return renderTtt(session);
    if (session.game === 'scramble') return renderScramble(session);
    return renderRps(session);
  }

  function endButtons(session) {
    return '<div class="nxg-actions">' + (state.isHost
      ? '<button type="button" class="nxg-btn" data-nxg-end="1">End game</button>'
      : '<button type="button" class="nxg-btn" data-nxg-end="1">Leave game</button>') + '</div>';
  }

  // ---------------------------------------------------------------- Tic-Tac-Toe

  var LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

  function tttWinner(board) {
    for (var i = 0; i < LINES.length; i++) {
      var l = LINES[i];
      if (board[l[0]] && board[l[0]] === board[l[1]] && board[l[0]] === board[l[2]]) {
        return { who: board[l[0]], line: l };
      }
    }
    if (board.every(function (c) { return !!c; })) return { who: 'draw', line: [] };
    return null;
  }

  function renderTtt(session) {
    var s = session.state;
    var friend = esc(state.friendName || 'Friend');
    var myMark = state.isHost ? 'X' : 'O';
    var theirMark = state.isHost ? 'O' : 'X';
    var safeBoard = Array.isArray(s.b) ? s.b.slice(0, 9).map(function (m) { return m === 'X' ? 'X' : m === 'O' ? 'O' : ''; }) : [];
    var wait = waitingText();
    var over = !!s.result;
    var myTurn = s.turn === (state.isHost ? 'host' : 'guest');
    var cells = '';
    for (var i = 0; i < 9; i++) {
      var mark = safeBoard[i] || '';
      var win = !!(s.line && s.line.indexOf(i) !== -1);
      var disabled = over || !myTurn || !state.wsReady || state.peers < 2 || !!mark;
      cells += '<button type="button" class="nxg-cell ' + (mark === 'X' ? 'x' : mark === 'O' ? 'o' : '') + (win ? ' win' : '') + '" data-nxg-cell="' + i + '"' + (disabled ? ' disabled' : '') + ' aria-label="Square ' + (i + 1) + (mark ? ', ' + mark : ', empty') + '">' + mark + '</button>';
    }
    var line;
    if (over) {
      if (s.result === 'draw') line = 'It’s a draw.';
      else if ((s.result === 'host') === state.isHost) line = '<span class="nxg-result">You win!</span>';
      else line = '<span class="nxg-result">' + friend + ' wins.</span>';
    } else if (wait) {
      line = wait;
    } else {
      line = myTurn ? '<b>Your turn</b> — you are ' + myMark : '<b>' + friend + '</b> is thinking… (' + theirMark + ')';
    }
    return [
      '<div class="nxg-row"><div>' + statusLine(line) + '</div>' + scoreChips(session) + '</div>',
      '<div class="nxg-board" role="grid" aria-label="Tic-Tac-Toe board">' + cells + '</div>',
      over ? '<div class="nxg-actions">' + (state.isHost ? '<button type="button" class="nxg-btn primary" data-nxg-next="1">Next round</button>' : '') + '<button type="button" class="nxg-btn" data-nxg-end="1">' + (state.isHost ? 'End game' : 'Leave game') + '</button></div>' : '',
      !over ? endButtons(session) : '',
      '<p class="nxg-note">Your messages keep working below — talk while you play. You are ' + myMark + '.</p>'
    ].join('');
  }

  function newTtt(hostStarts) {
    return {
      b: ['', '', '', '', '', '', '', '', ''],
      turn: hostStarts ? 'host' : 'guest',
      result: null,
      line: []
    };
  }

  function tttClick(index) {
    var session = state.session;
    if (!session || session.game !== 'ttt') return;
    var s = session.state;
    if (s.result || !Array.isArray(s.b) || s.b[index]) return;
    var side = state.isHost ? 'host' : 'guest';
    if (s.turn !== side) return;
    if (state.peers < 2) return;
    if (!state.isHost) {
      send({ t: 'action', id: session.id, action: { kind: 'move', i: index } });
      render();
      return;
    }
    hostTttMove(index);
  }

  function hostTttMove(index) {
    var session = state.session;
    if (!session || session.game !== 'ttt' || !state.isHost) return;
    var s = session.state;
    if (s.result || s.b[index] || s.turn !== 'host') return;
    s.b[index] = 'X';
    var win = tttWinner(s.b);
    if (win) {
      s.result = win.who === 'draw' ? 'draw' : 'host';
      s.line = win.line;
      if (win.who !== 'draw') session.scores.host++;
    } else {
      s.turn = 'guest';
    }
    pushState();
    render();
  }

  function nextTttRound() {
    var session = state.session;
    if (!session || !state.isHost || session.game !== 'ttt') return;
    session.state = newTtt(session.state.result === 'draw' ? true : session.state.result !== 'host');
    pushState();
    render();
  }

  // ---------------------------------------------------------------- Word Scramble

  function lcg(seed) {
    var s = seed >>> 0 || 1;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function wordFor(seed, round) {
    return WORDS[Math.abs((seed + round * 37) % WORDS.length)];
  }

  function scrambleWord(word, seed, round) {
    var chars = word.toUpperCase().split('');
    var rand = lcg((seed + round * 101) >>> 0);
    for (var i = chars.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var tmp = chars[i];
      chars[i] = chars[j];
      chars[j] = tmp;
    }
    var out = chars.join('');
    if (out === word.toUpperCase()) out = chars.slice(1).concat(chars[0]).join('');
    return out;
  }

  function newScramble() {
    return { phase: 'play', round: 1, winner: '', seed: (Math.random() * 2147483647) >>> 0 };
  }

  function renderScramble(session) {
    var s = session.state;
    var friend = esc(state.friendName || 'Friend');
    var wait = waitingText();
    var word = wordFor(s.seed, s.round);
    var scrambled = scrambleWord(word, s.seed, s.round);
    var status;
    if (s.phase === 'over') {
      var myScore = state.isHost ? session.scores.host : session.scores.guest;
      var theirScore = state.isHost ? session.scores.guest : session.scores.host;
      status = myScore > theirScore ? '<span class="nxg-result">You win the match!</span>'
        : myScore < theirScore ? '<span class="nxg-result">' + friend + ' wins the match.</span>'
        : '<span class="nxg-result">The match is a draw.</span>';
    } else if (s.phase === 'result') {
      var won = s.winner === (state.isHost ? 'host' : 'guest');
      status = (won ? '<span class="nxg-result">You got it!</span>' : '<span class="nxg-result">' + friend + ' got it.</span>')
        + ' The word was <b>' + esc(word) + '</b>.';
    } else if (wait) {
      status = wait;
    } else {
      status = '<b>Round ' + s.round + ' of ' + MAX_ROUNDS + '</b> — be the first to unscramble it.';
    }
    var body = '';
    if (s.phase === 'play') {
      body = [
        '<div class="nxg-scramble-word" aria-label="Scrambled word">' + esc(scrambled) + '</div>',
        '<div class="nxg-form"><input id="nxg-guess" maxlength="40" autocomplete="off" spellcheck="false" placeholder="Type the word…" value="' + esc(state.draft || '') + '"' + (wait ? ' disabled' : '') + '><button type="button" class="nxg-btn primary" data-nxg-guess="1"' + (wait ? ' disabled' : '') + '>Guess</button></div>',
        '<p class="nxg-note">Correct guesses are checked the moment you press Guess. Keep chatting below if you want a hint.</p>'
      ].join('');
    } else if (s.phase === 'result') {
      body = '<p class="nxg-note">Next round starts in a moment…</p>';
    } else {
      body = '<div class="nxg-actions"><button type="button" class="nxg-btn primary" data-nxg-again="1">Play again</button><button type="button" class="nxg-btn" data-nxg-end="1">End game</button></div>';
    }
    return [
      '<div class="nxg-row"><div>' + statusLine(status) + '</div>' + scoreChips(session) + '</div>',
      body,
      s.phase !== 'over' ? endButtons(session) : '',
      '<p class="nxg-note">You can keep texting below while you play.</p>'
    ].join('');
  }

  function submitGuess() {
    var session = state.session;
    if (!session || session.game !== 'scramble') return;
    var s = session.state;
    if (s.phase !== 'play' || state.peers < 2) return;
    var input = byId('nxg-guess');
    var guess = (input ? input.value : state.draft || '').trim();
    if (!guess) return;
    var word = wordFor(s.seed, s.round);
    state.draft = '';
    if (input) input.value = '';
    if (guess.toLowerCase() !== word.toLowerCase()) {
      var box = byId('nxg-guess');
      if (box) {
        box.classList.add('nxg-shake');
        box.placeholder = 'Not quite — try again';
        setTimeout(function () { box.classList.remove('nxg-shake'); }, 500);
        box.value = '';
        box.focus();
      }
      return;
    }
    if (state.isHost) {
      hostSolve('host');
    } else {
      send({ t: 'action', id: session.id, action: { kind: 'solve', round: s.round } });
      s.phase = 'wait';
      render();
      setTimeout(function () {
        if (state.session === session && state.session.state.phase === 'wait') {
          state.session.state.phase = 'play';
          render();
        }
      }, 2500);
    }
  }

  function hostSolve(who) {
    var session = state.session;
    if (!session || !state.isHost || session.game !== 'scramble') return;
    var s = session.state;
    if (s.phase !== 'play') return;
    s.phase = 'result';
    s.winner = who;
    if (who === 'host') session.scores.host++; else session.scores.guest++;
    pushState();
    render();
    scheduleScrambleNext();
  }

  function scheduleScrambleNext() {
    clearTimeout(state.gameTimer);
    state.gameTimer = setTimeout(function () {
      var session = state.session;
      if (!session || !state.isHost || session.game !== 'scramble') return;
      var s = session.state;
      if (s.phase !== 'result') return;
      if (s.round >= MAX_ROUNDS) {
        s.phase = 'over';
        s.winner = session.scores.host === session.scores.guest ? 'draw'
          : (session.scores.host > session.scores.guest ? 'host' : 'guest');
        pushState();
        render();
        return;
      }
      s.round += 1;
      s.phase = 'play';
      s.winner = '';
      pushState();
      render();
    }, 2600);
  }

  // ---------------------------------------------------------------- Rock Paper Scissors

  var RPS_BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };

  function newRps() {
    return { phase: 'play', round: 1, picks: { host: '', guest: '' }, result: '', picksShown: { host: '', guest: '' } };
  }

  function renderRps(session) {
    var s = session.state;
    var friend = esc(state.friendName || 'Friend');
    var wait = waitingText();
    var mySide = state.isHost ? 'host' : 'guest';
    var theirSide = state.isHost ? 'guest' : 'host';
    var myPick = s.picks[mySide];
    var theirPick = s.picks[theirSide];
    var status;
    if (s.phase === 'over') {
      var mine = state.isHost ? session.scores.host : session.scores.guest;
      var theirs = state.isHost ? session.scores.guest : session.scores.host;
      status = mine > theirs ? '<span class="nxg-result">You win the match!</span>'
        : mine < theirs ? '<span class="nxg-result">' + friend + ' wins the match.</span>'
        : '<span class="nxg-result">The match is a draw.</span>';
    } else if (s.phase === 'result') {
      var won = s.result === mySide;
      var tie = s.result === 'draw';
      status = tie ? '<span class="nxg-result">Tie round.</span>'
        : won ? '<span class="nxg-result">You win the round!</span>'
        : '<span class="nxg-result">' + friend + ' wins the round.</span>';
      status += ' You picked ' + esc(s.picksShown[mySide]) + ', ' + friend + ' picked ' + esc(s.picksShown[theirSide]) + '.';
    } else if (wait) {
      status = wait;
    } else if (myPick && !theirPick) {
      status = 'You picked <b>' + esc(myPick) + '</b>. Waiting for ' + friend + '…';
    } else if (!myPick && theirPick) {
      status = friend + ' has picked. <b>Your turn</b> — choose one.';
    } else {
      status = '<b>Round ' + s.round + '</b> — pick at the same time.';
    }
    var picks = '';
    ['rock', 'paper', 'scissors'].forEach(function (pick) {
      var label = pick.charAt(0).toUpperCase() + pick.slice(1);
      picks += '<button type="button" class="nxg-pick ' + (myPick === pick ? 'on' : '') + '" data-nxg-pick="' + pick + '"' + (s.phase !== 'play' || wait || myPick ? ' disabled' : '') + '>' + label + '</button>';
    });
    var footer = '';
    if (s.phase === 'over' && state.isHost) {
      footer = '<div class="nxg-actions"><button type="button" class="nxg-btn primary" data-nxg-again="1">Play again</button><button type="button" class="nxg-btn" data-nxg-end="1">End game</button></div>';
    } else if (s.phase !== 'over') {
      footer = endButtons(session);
    }
    return [
      '<div class="nxg-row"><div>' + statusLine(status) + '</div>' + scoreChips(session) + '</div>',
      '<div class="nxg-picks">' + picks + '</div>',
      footer,
      '<p class="nxg-note">First to 3 wins. Your chat messages still work below.</p>'
    ].join('');
  }

  function rpsPick(pick) {
    var session = state.session;
    if (!session || session.game !== 'rps') return;
    var s = session.state;
    if (s.phase !== 'play' || state.peers < 2) return;
    var side = state.isHost ? 'host' : 'guest';
    if (s.picks[side]) return;
    if (state.isHost) {
      s.picks.host = pick;
      hostMaybeResolveRps();
      if (s.phase === 'play') {
        // hostMaybeResolveRps already saved and sent the result when both had picked.
        pushState();
        render();
      }
    } else {
      s.picks.guest = pick;
      send({ t: 'action', id: session.id, action: { kind: 'pick', pick: pick } });
      render();
    }
  }

  function hostMaybeResolveRps() {
    var session = state.session;
    if (!session || !state.isHost || session.game !== 'rps') return;
    var s = session.state;
    if (s.phase !== 'play' || !s.picks.host || !s.picks.guest) return;
    s.picksShown = { host: s.picks.host, guest: s.picks.guest };
    if (s.picks.host === s.picks.guest) {
      s.result = 'draw';
    } else if (RPS_BEATS[s.picks.host] === s.picks.guest) {
      s.result = 'host';
      session.scores.host++;
    } else {
      s.result = 'guest';
      session.scores.guest++;
    }
    s.phase = 'result';
    pushState();
    render();
    scheduleRpsNext();
  }

  function scheduleRpsNext() {
    clearTimeout(state.gameTimer);
    state.gameTimer = setTimeout(function () {
      var session = state.session;
      if (!session || !state.isHost || session.game !== 'rps') return;
      var s = session.state;
      if (s.phase !== 'result') return;
      if (session.scores.host >= 3 || session.scores.guest >= 3) {
        s.phase = 'over';
        pushState();
        render();
        return;
      }
      s.round += 1;
      s.phase = 'play';
      s.picks = { host: '', guest: '' };
      s.picksShown = { host: '', guest: '' };
      s.result = '';
      pushState();
      render();
    }, 2600);
  }

  // ---------------------------------------------------------------- session

  function startGame(game) {
    if (!state.myHandle || !state.friendHandle) return;
    if (!GAME_META[game]) return;
    if (state.session) endSession(false);
    var session = {
      id: uid(),
      game: game,
      host: state.myHandle,
      hostName: state.myName,
      guest: state.friendHandle,
      guestName: state.friendName,
      scores: { host: 0, guest: 0 },
      startedAt: now(),
      state: game === 'ttt' ? newTtt(true) : game === 'scramble' ? newScramble() : newRps()
    };
    state.session = session;
    state.isHost = true;
    state.draft = '';
    toggleDock(true);
    render();
    connect();
    send({ t: 'start', session: publicSession(session) });
    if (state.wsReady && state.peers >= 2) {
      setTimeout(function () { if (state.isHost && state.session) pushState(); }, 250);
    }
  }

  function publicSession(session) {
    return {
      id: session.id,
      game: session.game,
      host: session.host,
      hostName: session.hostName,
      guest: session.guest,
      guestName: session.guestName,
      scores: { host: session.scores.host, guest: session.scores.guest },
      startedAt: session.startedAt,
      state: session.state
    };
  }

  function pushState() {
    if (!state.session || !state.isHost) return;
    send({ t: 'state', session: publicSession(state.session) });
  }

  function cleanScore(value) {
    var n = parseInt(value, 10);
    return Number.isFinite(n) ? Math.max(0, Math.min(99, n)) : 0;
  }

  function sanitizeIncoming(incoming) {
    if (!incoming || typeof incoming !== 'object') return null;
    if (!GAME_META[incoming.game] || typeof incoming.id !== 'string' || !incoming.id) return null;
    var raw = incoming.state && typeof incoming.state === 'object' ? incoming.state : {};
    var st = { phase: 'play' };
    if (incoming.game === 'ttt') {
      st.b = Array.isArray(raw.b) ? raw.b.slice(0, 9).map(function (m) { return m === 'X' ? 'X' : m === 'O' ? 'O' : ''; }) : ['', '', '', '', '', '', '', '', ''];
      st.turn = raw.turn === 'guest' ? 'guest' : 'host';
      st.result = raw.result === 'draw' ? 'draw' : raw.result === 'host' || raw.result === 'guest' ? raw.result : null;
      st.line = Array.isArray(raw.line) ? raw.line.filter(function (i) { return Number.isInteger(i) && i >= 0 && i < 9; }).slice(0, 3) : [];
    } else if (incoming.game === 'scramble') {
      st.seed = (Number(raw.seed) || 1) >>> 0;
      st.round = Math.max(1, Math.min(MAX_ROUNDS, parseInt(raw.round, 10) || 1));
      st.phase = raw.phase === 'result' || raw.phase === 'over' || raw.phase === 'wait' ? raw.phase : 'play';
      st.winner = raw.winner === 'host' || raw.winner === 'guest' ? raw.winner : '';
    } else if (incoming.game === 'rps') {
      st.round = Math.max(1, Math.min(MAX_ROUNDS, parseInt(raw.round, 10) || 1));
      st.phase = raw.phase === 'result' || raw.phase === 'over' ? raw.phase : 'play';
      st.picks = {
        host: RPS_BEATS[raw.picks && raw.picks.host] ? raw.picks.host : '',
        guest: RPS_BEATS[raw.picks && raw.picks.guest] ? raw.picks.guest : ''
      };
      st.picksShown = {
        host: RPS_BEATS[raw.picksShown && raw.picksShown.host] ? raw.picksShown.host : '',
        guest: RPS_BEATS[raw.picksShown && raw.picksShown.guest] ? raw.picksShown.guest : ''
      };
      st.result = raw.result === 'draw' || raw.result === 'host' || raw.result === 'guest' ? raw.result : '';
    }
    return {
      id: String(incoming.id).slice(0, 80),
      game: incoming.game,
      host: String(incoming.host || '').slice(0, 80),
      hostName: String(incoming.hostName || '').slice(0, 40),
      guest: String(incoming.guest || '').slice(0, 80),
      guestName: String(incoming.guestName || '').slice(0, 40),
      scores: { host: cleanScore(incoming.scores && incoming.scores.host), guest: cleanScore(incoming.scores && incoming.scores.guest) },
      startedAt: Number(incoming.startedAt) || now(),
      state: st
    };
  }

  function adoptSession(incoming, isResume, forced) {
    incoming = sanitizeIncoming(incoming);
    if (!incoming) return false;
    if (state.session && state.session.id === incoming.id) return false;
    if (!forced && state.session && state.isHost) {
      // Both pressed play at once: the game that started first wins.
      if (incoming.startedAt > state.session.startedAt) return false;
      if (incoming.startedAt === state.session.startedAt && incoming.id > state.session.id) return false;
    }
    var iAmHost = incoming.host === state.myHandle;
    state.session = {
      id: incoming.id,
      game: incoming.game,
      host: incoming.host,
      hostName: incoming.hostName,
      guest: incoming.guest,
      guestName: incoming.guestName,
      scores: incoming.scores || { host: 0, guest: 0 },
      startedAt: incoming.startedAt || now(),
      state: incoming.state || (incoming.game === 'ttt' ? newTtt(true) : incoming.game === 'scramble' ? newScramble() : newRps())
    };
    state.isHost = iAmHost;
    state.draft = '';
    toggleDock(true);
    render();
    send({ t: 'join', id: state.session.id });
    if (!isResume) showToast((incoming.hostName || 'Your friend') + ' started ' + (GAME_META[incoming.game] || {}).name, 'Join');
    return true;
  }

  function endSession(tellFriend, why) {
    var session = state.session;
    if (session && tellFriend) send({ t: 'end', id: session.id, why: why || '' });
    clearTimeout(state.gameTimer);
    state.session = null;
    state.isHost = false;
    state.draft = '';
    if (state.dockOpen) render();
    updateHeaderButton();
  }

  // ---------------------------------------------------------------- wire

  function wsUrl() {
    var base = SERVER.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:');
    return base.replace(/\/+$/, '') + '/room/' + state.roomKey;
  }

  function connect() {
    if (!state.roomKey || state.blocked) return;
    if (state.ws && (state.ws.readyState === 0 || state.ws.readyState === 1)) return;
    clearTimeout(state.retryTimer);
    state.connecting = true;
    state.lastError = '';
    renderLive();
    var ws;
    try {
      ws = new WebSocket(wsUrl());
    } catch (e) {
      state.connecting = false;
      state.lastError = 'Games are unavailable right now';
      renderLive();
      return;
    }
    state.ws = ws;
    ws.onopen = function () {
      if (state.ws !== ws) return;
      state.wsReady = true;
      state.connecting = false;
      state.lastError = '';
      state.peers = 1;
      send({ t: 'hello', from: state.myHandle });
      if (state.session && state.isHost) {
        send({ t: 'start', session: publicSession(state.session) });
        pushState();
      }
      if (state.dockOpen) render();
      updateHeaderButton();
    };
    ws.onmessage = function (event) {
      if (state.ws !== ws) return;
      var msg;
      try { msg = JSON.parse(event.data); } catch (e) { return; }
      onWire(msg);
    };
    ws.onclose = function (event) {
      if (state.ws !== ws) return;
      var wasReady = state.wsReady;
      state.wsReady = false;
      state.connecting = false;
      state.ws = null;
      state.peers = 0;
      if (event && event.code === 4001) {
        state.blocked = true;
        state.lastError = 'That room is full. Close other tabs, then press Play to try again';
        renderLive();
        updateHeaderButton();
        return;
      }
      if (state.dockOpen) {
        if (wasReady) state.lastError = 'Reconnecting…';
        renderLive();
      }
      updateHeaderButton();
      if (state.session || state.dockOpen) {
        clearTimeout(state.retryTimer);
        state.retryTimer = setTimeout(function () {
          if (state.session || state.dockOpen) connect();
        }, RECONNECT_MS);
      }
    };
    ws.onerror = function () {
      if (state.ws !== ws) return;
      state.lastError = 'Games are unavailable right now';
    };
  }

  function disconnect() {
    clearTimeout(state.retryTimer);
    if (state.ws) {
      try { state.ws.onclose = null; state.ws.close(); } catch (e) { /* ignore */ }
    }
    state.ws = null;
    state.wsReady = false;
    state.connecting = false;
    state.peers = 0;
  }

  function send(message) {
    if (!state.ws || state.ws.readyState !== 1) return false;
    try {
      state.ws.send(JSON.stringify(message));
      return true;
    } catch (e) {
      return false;
    }
  }

  function onWire(msg) {
    if (!msg || typeof msg.t !== 'string') return;
    if (msg.t === 'players') {
      state.peers = typeof msg.n === 'number' ? msg.n : state.peers;
      if (state.session && state.peers >= 2 && state.isHost) {
        setTimeout(function () { if (state.session && state.isHost) pushState(); }, 120);
      }
      if (state.dockOpen) render();
      renderLive();
      return;
    }
    if (msg.t === 'full') {
      state.blocked = true;
      state.wsReady = false;
      state.connecting = false;
      state.peers = 0;
      state.lastError = 'That room is full. Close other tabs, then press Play to try again';
      try { state.ws.close(); } catch (e) { /* already closing */ }
      state.ws = null;
      renderLive();
      updateHeaderButton();
      return;
    }
    if (msg.t === 'resume') {
      // "forced" means the relay already had a different game, for example when
      // both friends pressed Play at the same moment. The relay decides, not us.
      adoptSession(msg.session, !state.session, !!msg.forced);
      return;
    }
    if (msg.t === 'start') {
      // The relay only broadcasts a start it accepted, so it is always the
      // game to be on. Adopt it even if an older board is still on screen.
      adoptSession(msg.session, false, true);
      return;
    }
    if (msg.t === 'join') {
      if (state.session && state.isHost && (!msg.id || msg.id === state.session.id)) pushState();
      return;
    }
    if (msg.t === 'state') {
      if (!state.session || state.isHost) return;
      var clean = sanitizeIncoming(msg.session);
      if (clean && clean.id === state.session.id) {
        state.session = clean;
        state.draft = '';
        render();
      }
      return;
    }
    if (msg.t === 'action') {
      if (!state.session || !state.isHost) return;
      if (msg.id !== state.session.id) return;
      hostHandleAction(msg.action);
      return;
    }
    if (msg.t === 'end') {
      if (state.session && (!msg.id || msg.id === state.session.id)) {
        clearTimeout(state.gameTimer);
        state.session = null;
        state.isHost = false;
        state.draft = '';
        render();
        showToast(msg.why === 'left' ? 'Your friend left the chat, so the game ended.' : 'The game ended.', '');
      }
      return;
    }
  }

  function hostHandleAction(action) {
    if (!action || typeof action !== 'object') return;
    var session = state.session;
    if (!session) return;
    if (session.game === 'ttt' && action.kind === 'move') {
      var i = Number(action.i);
      if (!Number.isInteger(i) || i < 0 || i > 8) return;
      var s = session.state;
      if (s.result || s.turn !== 'guest' || s.b[i]) return;
      s.b[i] = 'O';
      var win = tttWinner(s.b);
      if (win) {
        s.result = win.who === 'draw' ? 'draw' : 'guest';
        s.line = win.line;
        if (win.who !== 'draw') session.scores.guest++;
      } else {
        s.turn = 'host';
      }
      pushState();
      render();
      return;
    }
    if (session.game === 'scramble' && action.kind === 'solve') {
      if (session.state.phase !== 'play') return;
      if (Number(action.round) !== session.state.round) return;
      hostSolve('guest');
      return;
    }
    if (session.game === 'rps' && action.kind === 'pick') {
      var pick = String(action.pick || '');
      if (!RPS_BEATS[pick]) return;
      if (session.state.phase !== 'play' || session.state.picks.guest) return;
      session.state.picks.guest = pick;
      hostMaybeResolveRps();
      pushState();
      render();
    }
  }

  // ---------------------------------------------------------------- context detection

  function readContext() {
    var header = byId('pm-thread-header');
    var form = byId('pm-thread-form');
    var active = document.querySelector('.pm-convo-item.active-convo');
    var username = byId('username-display');
    if (!header || !form || !active) return null;
    if (form.classList.contains('hidden')) return null;
    var myName = (username && username.textContent || '').trim();
    var friendName = (byId('pm-thread-title') && byId('pm-thread-title').textContent || '').trim();
    var friendHandle = active.getAttribute('data-handle') || '';
    if (!myName || !friendName || !friendHandle) return null;
    return {
      myName: myName,
      myHandle: handleFor(myName),
      friendName: friendName,
      friendHandle: friendHandle
    };
  }

  function syncContext() {
    ensureUi();
    var ctx = readContext();
    if (!ctx) {
      if (state.session) endSession(true, 'left');
      byId('nxg-play-btn') && byId('nxg-play-btn').classList.add('hidden');
      if (state.dockOpen) toggleDock(false);
      disconnect();
      state.friendHandle = '';
      state.myHandle = '';
      return;
    }
    byId('nxg-play-btn') && byId('nxg-play-btn').classList.remove('hidden');
    var key = ctx.myHandle + '|' + ctx.friendHandle;
    var changed = key !== state.lastContext;
    state.myName = ctx.myName;
    state.myHandle = ctx.myHandle;
    state.friendName = ctx.friendName;
    state.friendHandle = ctx.friendHandle;
    state.lastContext = key;
    var pair = [ctx.myHandle.toLowerCase(), ctx.friendHandle.toLowerCase()].sort().join('|');
    state.roomKey = ROOM_PREFIX + hashText(pair);
    if (changed) {
      if (state.session) endSession(true, 'left');
      disconnect();
      state.blocked = false;
      state.peers = 0;
      render();
    }
    // Both friends connect as soon as they have the chat open, so a game can
    // arrive even while the board is hidden.
    if (!state.blocked) connect();
  }

  // ---------------------------------------------------------------- events

  function onDockClick(event) {
    var target = event.target && event.target.closest ? event.target.closest('[data-nxg-game],[data-nxg-cell],[data-nxg-pick],[data-nxg-guess],[data-nxg-next],[data-nxg-again],[data-nxg-end],[data-nxg-chat]') : null;
    if (!target) return;
    if (target.hasAttribute('data-nxg-chat')) {
      toggleDock(false);
      var input = byId('pm-message-input');
      if (input) {
        try { input.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
        input.focus();
      }
      return;
    }
    var game = target.getAttribute('data-nxg-game');
    if (game) { startGame(game); return; }
    var cell = target.getAttribute('data-nxg-cell');
    if (cell !== null) { tttClick(Number(cell)); return; }
    var pick = target.getAttribute('data-nxg-pick');
    if (pick) { rpsPick(pick); return; }
    if (target.hasAttribute('data-nxg-guess')) { submitGuess(); return; }
    if (target.hasAttribute('data-nxg-next')) { nextTttRound(); return; }
    if (target.hasAttribute('data-nxg-again')) { playAgain(); return; }
    if (target.hasAttribute('data-nxg-end')) { endSession(true); showToast('Game ended.', ''); return; }
  }

  function playAgain() {
    var session = state.session;
    if (!session || !state.isHost) return;
    if (session.game === 'scramble') {
      session.scores = { host: 0, guest: 0 };
      session.state = newScramble();
      pushState();
      render();
    } else {
      session.scores = { host: 0, guest: 0 };
      session.state = newRps();
      pushState();
      render();
    }
  }

  function showToast(text, actionLabel) {
    clearTimeout(state.toastTimer);
    var old = byId('nxg-toast');
    if (old) old.remove();
    var toast = document.createElement('div');
    toast.id = 'nxg-toast';
    toast.className = 'nxg-toast';
    toast.innerHTML = '<span>' + esc(text) + '</span>' + (actionLabel ? '<button type="button" data-nxg-toast-join="1">' + esc(actionLabel) + '</button>' : '') + '<button type="button" class="nxg-toast-x" aria-label="Dismiss">✕</button>';
    document.body.appendChild(toast);
    toast.addEventListener('click', function (e) {
      if (e.target.closest('[data-nxg-toast-join]')) {
        if (state.friendHandle && typeof window.openPmConversation === 'function') {
          if (typeof window.switchTab === 'function') window.switchTab('pms');
          window.openPmConversation(state.friendHandle);
        }
        toggleDock(true);
        toast.remove();
        return;
      }
      if (e.target.closest('.nxg-toast-x') || e.target === toast) toast.remove();
    });
    state.toastTimer = setTimeout(function () { if (toast.parentNode) toast.remove(); }, 9000);
  }

  // Keep the composer draft while boards re-render.
  document.addEventListener('input', function (event) {
    if (event.target && event.target.id === 'nxg-guess') {
      state.draft = event.target.value;
    }
  }, true);

  // ---------------------------------------------------------------- boot

  function boot() {
    ensureStyles();
    syncContext();
    state.uiTimer = setInterval(syncContext, 700);
    window.addEventListener('pagehide', function () { clearInterval(state.uiTimer); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    setTimeout(boot, 0);
  }

  window.nxGames = {
    state: state,
    start: startGame
  };
})();
