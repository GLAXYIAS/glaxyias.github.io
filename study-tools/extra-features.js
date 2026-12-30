/* ==========================================================================
   Null_X Upgrade Pack  v1.1.2
   --------------------------------------------------------------------------
   Everything here is additive. It does not modify study-app.js; it reads the game
   list that study-app.js already builds and wraps window.launchGame() so it can
   remember what you played.

   Features
   1. Command palette (Ctrl/Cmd + K) - search every game, run quick actions
   2. Keyboard shortcuts sheet (press ?)
   3. XP + levels with a chip in the top bar
   4. 45 unlockable achievements with pop-ups and confetti
   5. Personal stats (games played, unique games, play time, favorites, streak)
   6. Daily check-in streak bonus
   7. "Recently opened" row on the home screen + a daily pick with bonus points
   8. Six colour themes for the site
   9. Back-to-top button

   Load with:  <script src="study-tools/extra-features.js?v=1" defer></script>
   ========================================================================== */
(function () {
  'use strict';

  /* Popup messages (toasts) are off for now. Set POPUPS_ON to true to show them again. */
  var POPUPS_ON = false;

  if (window.__nxUpgradeLoaded) return;
  window.__nxUpgradeLoaded = true;

  var KEY = {
    xp: 'nxup_xp',
    stats: 'nxup_stats',
    ach: 'nxup_ach',
    streak: 'nxup_streak',
    theme: 'nxup_theme',
    play: 'nxup_play',
    help: 'nxup_help_seen'
  };

  /* ------------------------------------------------------------------ */
  /* Storage helpers                                                     */
  /* ------------------------------------------------------------------ */
  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw === null || raw === undefined || raw === '') return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) { /* private mode / storage full - ignore */ }
  }

  function remove(key) {
    try { localStorage.removeItem(key); } catch (e) {}
  }

  function num(value, fallback) {
    var n = Number(value);
    return isFinite(n) ? n : fallback;
  }

  /* ------------------------------------------------------------------ */
  /* State                                                               */
  /* ------------------------------------------------------------------ */
  var savedStats = read(KEY.stats, {}) || {};

  var state = {
    xp: num(read(KEY.xp, 0), 0),
    theme: read(KEY.theme, 'purple'),
    helpSeen: !!read(KEY.help, false),
    stats: {
      launches: num(savedStats.launches, 0),
      playMs: num(savedStats.playMs, 0),
      favs: num(savedStats.favs, 0),
      bestStreak: num(savedStats.bestStreak, 0),
      unique: (savedStats.unique && typeof savedStats.unique === 'object') ? savedStats.unique : {},
      perGame: (savedStats.perGame && typeof savedStats.perGame === 'object') ? savedStats.perGame : {},
      history: Array.isArray(savedStats.history) ? savedStats.history : [],
      nightOwl: !!savedStats.nightOwl,
      earlyBird: !!savedStats.earlyBird,
      usedPalette: !!savedStats.usedPalette,
      usedShortcuts: !!savedStats.usedShortcuts,
      usedRandom: !!savedStats.usedRandom,
      usedLock: !!savedStats.usedLock,
      themeChanged: !!savedStats.themeChanged,
      themes: Array.isArray(savedStats.themes) ? savedStats.themes.slice(0, 12) : [],
      dailyPicks: num(savedStats.dailyPicks, 0),
      daysVisited: num(savedStats.daysVisited, 0),
      weekendLaunches: num(savedStats.weekendLaunches, 0),
      sessions: num(savedStats.sessions, 0),
      longestSessionMs: num(savedStats.longestSessionMs, 0),
      daily: (savedStats.daily && typeof savedStats.daily === 'object' && !Array.isArray(savedStats.daily))
        ? {
            day: String(savedStats.daily.day || ''),
            ids: (savedStats.daily.ids && typeof savedStats.daily.ids === 'object') ? savedStats.daily.ids : {}
          }
        : { day: '', ids: {} },
      xpDay: String(savedStats.xpDay || ''),
      xpToday: num(savedStats.xpToday, 0),
      playXpDay: String(savedStats.playXpDay || ''),
      playXpToday: num(savedStats.playXpToday, 0)
    },
    ach: read(KEY.ach, {}) || {},
    streak: read(KEY.streak, { day: '', count: 0 }) || { day: '', count: 0 }
  };

  if (!state.ach || typeof state.ach !== 'object' || Array.isArray(state.ach)) state.ach = {};
  if (!state.streak || typeof state.streak !== 'object') state.streak = { day: '', count: 0 };

  function saveStats() { write(KEY.stats, state.stats); }

  /* ------------------------------------------------------------------ */
  /* Game list (read-only view of what study-app.js already has)              */
  /* ------------------------------------------------------------------ */
  var gameCache = { list: [], byId: {} };

  /* The cache below can be filled before study-tools/site-helper.js removes the down games
     from _0xData, so every read checks availability against study-app.js as well. */
  function gameUnavailable(g) {
    try {
      /* Link-only cards open a shop page. They are not games, so they never
         enter the daily pick, the random pick or these search results. */
      if (g && g.linkOnly) return true;
      return typeof nxGameOutOfOrder === 'function' && nxGameOutOfOrder(g);
    } catch (e) { return false; }
  }

  function refreshGames() {
    var list = [];
    try {
      if (typeof _0xData !== 'undefined' && Array.isArray(_0xData)) {
        list = _0xData.filter(function (g) { return !gameUnavailable(g); });
      }
    } catch (e) { /* study-app.js not loaded yet */ }

    if (!list.length && Array.isArray(window.__nxGridSource)) {
      list = window.__nxGridSource.slice();
    }

    if (!list.length) {
      var cards = document.querySelectorAll('.game-card[data-game-id]');
      for (var i = 0; i < cards.length; i++) {
        var card = cards[i];
        var h3 = card.querySelector('h3');
        var img = card.querySelector('img');
        list.push({
          id: card.getAttribute('data-game-id'),
          title: h3 ? h3.textContent : 'Game',
          image: img ? img.getAttribute('src') : '',
          desc: ''
        });
      }
    }

    var byId = {};
    var clean = [];
    for (var j = 0; j < list.length; j++) {
      var g = list[j] || {};
      if (g.id === undefined || g.id === null) continue;
      var entry = {
        id: String(g.id),
        title: String(g.title || 'Game'),
        image: String(g.image || ''),
        desc: String(g.desc || '')
      };
      clean.push(entry);
      byId[entry.id] = entry;
    }
    gameCache = { list: clean, byId: byId };
    return gameCache;
  }

  function gameById(id) {
    if (!gameCache.list.length) refreshGames();
    return gameCache.byId[String(id)] || null;
  }

  /* ------------------------------------------------------------------ */
  /* Level maths                                                         */
  /*   Level 1 at 0 XP, level 2 at 100, 3 at 300, 4 at 600, 5 at 1000...  */
  /* ------------------------------------------------------------------ */
  function xpForLevel(level) {
    var n = Math.max(1, level);
    return 50 * (n - 1) * n;
  }

  function levelInfo(xp) {
    xp = Math.max(0, num(xp, 0));
    var level = 1;
    while (level < 99 && xp >= xpForLevel(level + 1)) level++;
    var base = xpForLevel(level);
    var next = xpForLevel(level + 1);
    var span = Math.max(1, next - base);
    var into = xp - base;
    var maxed = level >= 99;
    return {
      level: level,
      xp: xp,
      into: into,
      need: maxed ? 0 : Math.max(0, next - xp),
      pct: maxed ? 100 : Math.max(0, Math.min(100, (into / span) * 100))
    };
  }

  /* ------------------------------------------------------------------ */
  /* Achievements                                                        */
  /* ------------------------------------------------------------------ */
  /* Material Symbols SVG (see study-tools/icons.js) — the UI never uses emoji. */
  function svgIcon(name, size) {
    if (typeof window.nxIcon === 'function') return window.nxIcon(name, { size: size || 18 });
    return '';
  }

  function uniqueCount() {
    return Object.keys(state.stats.unique || {}).length;
  }

  function maxGamePlays() {
    var best = 0;
    var per = state.stats.perGame || {};
    for (var id in per) {
      if (!Object.prototype.hasOwnProperty.call(per, id)) continue;
      var n = num(per[id] && per[id].count, 0);
      if (n > best) best = n;
    }
    return best;
  }

  function todayUniqueCount() {
    var daily = state.stats.daily;
    if (!daily || daily.day !== dayKey(new Date())) return 0;
    return Object.keys(daily.ids || {}).length;
  }

  function playHours() {
    return num(state.stats.playMs, 0) / 3600000;
  }

  function levelNow() {
    return levelInfo(state.xp).level;
  }

  function unlockedCount() {
    return Object.keys(state.ach || {}).length;
  }

  var ACHIEVEMENTS = [
    { id: 'first_launch', icon: 'sports_esports', title: 'Press Start', desc: 'Launch your first game', xp: 20,
      progress: function () { return [state.stats.launches, 1]; },
      test: function () { return state.stats.launches >= 1; } },
    { id: 'launch_5', icon: 'local_fire_department', title: 'Warmed Up', desc: 'Launch 5 games', xp: 25,
      progress: function () { return [state.stats.launches, 5]; },
      test: function () { return state.stats.launches >= 5; } },
    { id: 'launch_10', icon: 'bolt', title: 'Regular', desc: 'Launch 10 games', xp: 30,
      progress: function () { return [state.stats.launches, 10]; },
      test: function () { return state.stats.launches >= 10; } },
    { id: 'launch_25', icon: 'videogame_asset', title: 'Arcade Rat', desc: 'Launch 25 games', xp: 50,
      progress: function () { return [state.stats.launches, 25]; },
      test: function () { return state.stats.launches >= 25; } },
    { id: 'launch_50', icon: 'smart_toy', title: 'No-Life Legend', desc: 'Launch 50 games', xp: 80,
      progress: function () { return [state.stats.launches, 50]; },
      test: function () { return state.stats.launches >= 50; } },
    { id: 'unique_10', icon: 'explore', title: 'Explorer', desc: 'Play 10 different games', xp: 40,
      progress: function () { return [uniqueCount(), 10]; },
      test: function () { return uniqueCount() >= 10; } },
    { id: 'unique_25', icon: 'map', title: 'Cartographer', desc: 'Play 25 different games', xp: 70,
      progress: function () { return [uniqueCount(), 25]; },
      test: function () { return uniqueCount() >= 25; } },
    { id: 'favorite_1', icon: 'star', title: 'Collector', desc: 'Favorite your first game', xp: 15,
      progress: function () { return [state.stats.favs, 1]; },
      test: function () { return state.stats.favs >= 1; } },
    { id: 'favorite_5', icon: 'favorite', title: 'Curator', desc: 'Favorite 5 games', xp: 30,
      progress: function () { return [state.stats.favs, 5]; },
      test: function () { return state.stats.favs >= 5; } },
    { id: 'streak_3', icon: 'event', title: 'On a Roll', desc: 'Visit 3 days in a row', xp: 40,
      progress: function () { return [state.streak.count, 3]; },
      test: function () { return state.streak.count >= 3; } },
    { id: 'streak_7', icon: 'emoji_events', title: 'Week Warrior', desc: 'Visit 7 days in a row', xp: 90,
      progress: function () { return [state.streak.count, 7]; },
      test: function () { return state.streak.count >= 7; } },
    { id: 'night_owl', icon: 'bedtime', title: 'Night Owl', desc: 'Start a game between midnight and 4 AM', xp: 30,
      test: function () { return !!state.stats.nightOwl; } },
    { id: 'early_bird', icon: 'wb_twilight', title: 'Early Bird', desc: 'Start a game between 5 AM and 8 AM', xp: 30,
      test: function () { return !!state.stats.earlyBird; } },
    { id: 'play_1h', icon: 'timer', title: 'One More Game', desc: 'Play for 1 hour in total', xp: 60,
      progress: function () { return [state.stats.playMs / 3600000, 1]; },
      test: function () { return state.stats.playMs >= 60 * 60 * 1000; } },
    { id: 'level_5', icon: 'rocket_launch', title: 'Rising Star', desc: 'Reach level 5', xp: 50,
      progress: function () { return [levelNow(), 5]; },
      test: function () { return levelNow() >= 5; } },
    { id: 'power_user', icon: 'keyboard', title: 'Power User', desc: 'Open the command palette', xp: 20,
      test: function () { return !!state.stats.usedPalette; } },
    { id: 'makeover', icon: 'palette', title: 'Makeover', desc: 'Change the site colour theme', xp: 20,
      test: function () { return !!state.stats.themeChanged; } },

    /* Harder goals. Each one shows how close you are. */
    { id: 'launch_100', icon: 'sports_esports', title: 'Century Club', desc: 'Launch 100 games', xp: 120,
      progress: function () { return [state.stats.launches, 100]; },
      test: function () { return state.stats.launches >= 100; } },
    { id: 'launch_250', icon: 'emoji_events', title: 'Arcade Legend', desc: 'Launch 250 games', xp: 280,
      progress: function () { return [state.stats.launches, 250]; },
      test: function () { return state.stats.launches >= 250; } },
    { id: 'unique_50', icon: 'explore', title: 'World Tour', desc: 'Play 50 different games', xp: 140,
      progress: function () { return [uniqueCount(), 50]; },
      test: function () { return uniqueCount() >= 50; } },
    { id: 'unique_100', icon: 'map', title: 'Game Hopper', desc: 'Play 100 different games', xp: 320,
      progress: function () { return [uniqueCount(), 100]; },
      test: function () { return uniqueCount() >= 100; } },
    { id: 'favorite_10', icon: 'star', title: 'Shelf of Fame', desc: 'Favorite 10 games', xp: 70,
      progress: function () { return [state.stats.favs, 10]; },
      test: function () { return state.stats.favs >= 10; } },
    { id: 'favorite_25', icon: 'favorite', title: 'Museum Curator', desc: 'Favorite 25 games', xp: 180,
      progress: function () { return [state.stats.favs, 25]; },
      test: function () { return state.stats.favs >= 25; } },
    { id: 'streak_14', icon: 'event', title: 'Two Week Titan', desc: 'Visit 14 days in a row', xp: 180,
      progress: function () { return [state.stats.bestStreak, 14]; },
      test: function () { return state.stats.bestStreak >= 14; } },
    { id: 'streak_30', icon: 'local_fire_department', title: 'Monthly Master', desc: 'Visit 30 days in a row', xp: 420,
      progress: function () { return [state.stats.bestStreak, 30]; },
      test: function () { return state.stats.bestStreak >= 30; } },
    { id: 'play_10h', icon: 'timer', title: 'Dedicated', desc: 'Play for 10 hours in total', xp: 180,
      progress: function () { return [playHours(), 10]; },
      test: function () { return state.stats.playMs >= 10 * 60 * 60 * 1000; } },
    { id: 'play_50h', icon: 'rocket_launch', title: 'Time Traveler', desc: 'Play for 50 hours in total', xp: 600,
      progress: function () { return [playHours(), 50]; },
      test: function () { return state.stats.playMs >= 50 * 60 * 60 * 1000; } },
    { id: 'level_10', icon: 'bolt', title: 'Double Digits', desc: 'Reach level 10', xp: 150,
      progress: function () { return [levelNow(), 10]; },
      test: function () { return levelNow() >= 10; } },
    { id: 'level_25', icon: 'emoji_events', title: 'Quarter Century', desc: 'Reach level 25', xp: 450,
      progress: function () { return [levelNow(), 25]; },
      test: function () { return levelNow() >= 25; } },
    { id: 'daily_10', icon: 'gps_fixed', title: 'Daily Devotee', desc: 'Play 10 daily picks', xp: 120,
      progress: function () { return [state.stats.dailyPicks, 10]; },
      test: function () { return state.stats.dailyPicks >= 10; } },
    { id: 'daily_50', icon: 'event', title: 'Daily Champion', desc: 'Play 50 daily picks', xp: 380,
      progress: function () { return [state.stats.dailyPicks, 50]; },
      test: function () { return state.stats.dailyPicks >= 50; } },
    { id: 'game_10', icon: 'videogame_asset', title: 'Loyal Player', desc: 'Play the same game 10 times', xp: 90,
      progress: function () { return [maxGamePlays(), 10]; },
      test: function () { return maxGamePlays() >= 10; } },
    { id: 'game_25', icon: 'sports_esports', title: 'True Fan', desc: 'Play the same game 25 times', xp: 240,
      progress: function () { return [maxGamePlays(), 25]; },
      test: function () { return maxGamePlays() >= 25; } },
    { id: 'marathon', icon: 'timer', title: 'Marathon', desc: 'Play for 2 hours in one session', xp: 150,
      progress: function () { return [state.stats.longestSessionMs / 3600000, 2]; },
      test: function () { return state.stats.longestSessionMs >= 2 * 60 * 60 * 1000; } },
    { id: 'weekend_10', icon: 'event', title: 'Weekend Warrior', desc: 'Launch 10 games on a weekend', xp: 80,
      progress: function () { return [state.stats.weekendLaunches, 10]; },
      test: function () { return state.stats.weekendLaunches >= 10; } },
    { id: 'daily_5_games', icon: 'explore', title: 'Busy Day', desc: 'Play 5 different games in one day', xp: 80,
      progress: function () { return [todayUniqueCount(), 5]; },
      test: function () { return todayUniqueCount() >= 5; } },
    { id: 'daily_10_games', icon: 'map', title: 'Game Marathon', desc: 'Play 10 different games in one day', xp: 200,
      progress: function () { return [todayUniqueCount(), 10]; },
      test: function () { return todayUniqueCount() >= 10; } },
    { id: 'night_and_early', icon: 'wb_twilight', title: 'Around the Clock', desc: 'Earn Night Owl and Early Bird', xp: 90,
      test: function () { return !!state.stats.nightOwl && !!state.stats.earlyBird; } },
    { id: 'themes_5', icon: 'palette', title: 'Interior Designer', desc: 'Try 5 colour themes', xp: 70,
      progress: function () { return [state.stats.themes.length, 5]; },
      test: function () { return state.stats.themes.length >= 5; } },
    { id: 'shortcuts', icon: 'keyboard', title: 'Read the Manual', desc: 'Open the keyboard shortcuts', xp: 25,
      test: function () { return !!state.stats.usedShortcuts; } },
    { id: 'random', icon: 'casino', title: 'Feeling Lucky', desc: 'Launch a random game', xp: 30,
      test: function () { return !!state.stats.usedRandom; } },
    { id: 'lock', icon: 'lock', title: 'Locked Down', desc: 'Use the site lock', xp: 30,
      test: function () { return !!state.stats.usedLock; } },
    { id: 'xp_10000', icon: 'star', title: 'XP Hoarder', desc: 'Collect 10,000 XP', xp: 300,
      progress: function () { return [state.xp, 10000]; },
      test: function () { return state.xp >= 10000; } },
    { id: 'hunter_10', icon: 'emoji_events', title: 'Achievement Hunter', desc: 'Unlock 10 achievements', xp: 120,
      progress: function () { return [unlockedCount(), 10]; },
      test: function () { return unlockedCount() >= 10; } },
    { id: 'hunter_25', icon: 'local_fire_department', title: 'Completionist', desc: 'Unlock 25 achievements', xp: 400,
      progress: function () { return [unlockedCount(), 25]; },
      test: function () { return unlockedCount() >= 25; } }
  ];

  var checking = false;

  function checkAchievements() {
    if (checking) return;
    checking = true;

    var unlocked = [];
    var levelBefore = levelInfo(state.xp).level;
    for (var pass = 0; pass < 4; pass++) {
      var found = false;
      for (var i = 0; i < ACHIEVEMENTS.length; i++) {
        var a = ACHIEVEMENTS[i];
        if (state.ach[a.id]) continue;
        var ok = false;
        try { ok = !!a.test(); } catch (e) { ok = false; }
        if (!ok) continue;
        state.ach[a.id] = Date.now();
        addXp(a.xp, { silent: true });
        unlocked.push(a);
        found = true;
      }
      if (!found) break;
    }

    if (unlocked.length) {
      write(KEY.ach, state.ach);
      announceLevelUp(levelBefore);
      updateLevelChip();
      if (unlocked.length > 3) {
        var gainedXp = 0;
        for (var u = 0; u < unlocked.length; u++) gainedXp += num(unlocked[u].xp, 0);
        toast('emoji_events', unlocked.length + ' achievements unlocked!', 'Open your progress to see them', '+' + gainedXp + ' XP');
        confetti();
      } else {
        unlocked.forEach(function (a, index) {
          setTimeout(function () {
            toast(a.icon, 'Achievement unlocked: ' + a.title, a.desc, '+' + a.xp + ' XP');
            confetti();
          }, index * 450);
        });
      }
      setDockDot(true);
      renderDashboardIfOpen();
    }

    checking = false;
  }

  /* ------------------------------------------------------------------ */
  /* Toast + confetti                                                    */
  /* ------------------------------------------------------------------ */
  var toastHost = null;

  function ensureToastHost() {
    if (toastHost && document.body.contains(toastHost)) return toastHost;
    toastHost = document.getElementById('nxup-toasts');
    if (!toastHost) {
      toastHost = document.createElement('div');
      toastHost.id = 'nxup-toasts';
      toastHost.setAttribute('role', 'status');
      toastHost.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastHost);
    }
    return toastHost;
  }

  function toast(iconName, title, message, meta) {
    if (!POPUPS_ON) return;
    var host = ensureToastHost();
    var el = document.createElement('div');
    el.className = 'nxup-toast';

    var iconEl = document.createElement('span');
    iconEl.className = 'nxup-toast-icon';
    iconEl.innerHTML = svgIcon(iconName, 18) || svgIcon('auto_awesome', 18);
    el.appendChild(iconEl);

    var text = document.createElement('span');
    var t = document.createElement('span');
    t.className = 'nxup-toast-title';
    t.textContent = String(title || '');
    text.appendChild(t);
    if (message) {
      var m = document.createElement('span');
      m.className = 'nxup-toast-msg';
      m.textContent = String(message);
      text.appendChild(m);
    }
    el.appendChild(text);

    if (meta) {
      var xpEl = document.createElement('span');
      xpEl.className = 'nxup-toast-xp';
      xpEl.textContent = String(meta);
      el.appendChild(xpEl);
    }

    function dismiss() {
      if (!el.parentNode) return;
      el.classList.add('nxup-out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
    }

    el.addEventListener('click', dismiss);
    host.appendChild(el);

    while (host.children.length > 4) host.removeChild(host.firstChild);
    setTimeout(dismiss, 4400);
    return el;
  }

  function confetti() {
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    } catch (e) {}

    var canvas = document.getElementById('nxup-confetti');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'nxup-confetti';
      canvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(canvas);
    }

    var ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;

    var w = window.innerWidth || 1024;
    var h = window.innerHeight || 768;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var colors = ['#8b00ff', '#c084fc', '#ffd166', '#00d97e', '#ff2d55', '#00c2ff'];
    var parts = [];
    for (var i = 0; i < 90; i++) {
      parts.push({
        x: w * 0.5 + (Math.random() - 0.5) * w * 0.55,
        y: h * 0.32,
        vx: (Math.random() - 0.5) * 10,
        vy: Math.random() * -9 - 3,
        g: 0.28 + Math.random() * 0.18,
        size: 4 + Math.random() * 6,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.35,
        color: colors[i % colors.length]
      });
    }

    var start = (window.performance && performance.now) ? performance.now() : Date.now();

    function frame(now) {
      var t = now || Date.now();
      ctx.clearRect(0, 0, w, h);
      for (var k = 0; k < parts.length; k++) {
        var p = parts[k];
        p.vy += p.g;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
      }
      if (t - start < 1750) {
        requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, w, h);
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      }
    }

    requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------ */
  /* Level chip / dock                                                   */
  /* ------------------------------------------------------------------ */
  var chipEl = null;
  var dockDot = null;

  function updateLevelChip() {
    if (!chipEl) return;
    var info = levelInfo(state.xp);
    var lvl = chipEl.querySelector('.nxup-chip-level');
    var fill = chipEl.querySelector('.nxup-chip-fill');
    if (lvl) lvl.textContent = 'LVL ' + info.level;
    if (fill) fill.style.width = info.pct.toFixed(1) + '%';
    chipEl.title = 'Level ' + info.level + ' · ' + info.xp + ' XP' +
      (info.need ? ' · ' + info.need + ' XP to level ' + (info.level + 1) : ' · max level');
    chipEl.setAttribute('aria-label', chipEl.title + '. Open stats.');
  }

  function setDockDot(on) {
    if (!dockDot) return;
    dockDot.style.display = on ? 'block' : 'none';
  }

  function buildLevelChip() {
    var statsBar = document.querySelector('.top-bar-stats');
    if (!statsBar || document.getElementById('nxup-level-chip')) {
      chipEl = document.getElementById('nxup-level-chip');
      updateLevelChip();
      return;
    }
    chipEl = document.createElement('button');
    chipEl.type = 'button';
    chipEl.id = 'nxup-level-chip';
    chipEl.innerHTML =
      '<span class="nxup-chip-level">LVL 1</span>' +
      '<span class="nxup-chip-bar"><span class="nxup-chip-fill"></span></span>';
    chipEl.addEventListener('click', function () { openDashboard('overview'); });
    statsBar.appendChild(chipEl);
    updateLevelChip();
  }

  function openThemePicker() {
    if (typeof window.nxOpenBackgroundPicker === 'function') {
      window.nxOpenBackgroundPicker();
      return;
    }
    if (window.NXThemes && typeof window.NXThemes.openPicker === 'function') {
      window.NXThemes.openPicker();
      return;
    }
    openDashboard('overview');
  }

  function buildDock() {
    if (document.getElementById('nxup-dock')) return;

    var dock = document.createElement('div');
    dock.id = 'nxup-dock';
    dock.setAttribute('role', 'toolbar');
    dock.setAttribute('aria-label', 'Site tools');

    var paletteBtn = document.createElement('button');
    paletteBtn.type = 'button';
    paletteBtn.className = 'nxup-dock-btn nxup-cmd';
    paletteBtn.id = 'nxup-open-palette';
    paletteBtn.title = 'Search titles & commands (Ctrl+K)';
    paletteBtn.setAttribute('aria-label', 'Search titles and commands');
    paletteBtn.textContent = '⌘K';
    paletteBtn.addEventListener('click', function () { openPalette(); });

    var dashBtn = document.createElement('button');
    dashBtn.type = 'button';
    dashBtn.className = 'nxup-dock-btn';
    dashBtn.id = 'nxup-open-dash';
    dashBtn.title = 'Stats & achievements';
    dashBtn.setAttribute('aria-label', 'Open stats and achievements');
    dashBtn.innerHTML = svgIcon('emoji_events', 18);
    dockDot = document.createElement('span');
    dockDot.className = 'nxup-dot';
    dockDot.style.display = 'none';
    dockDot.setAttribute('aria-hidden', 'true');
    dashBtn.appendChild(dockDot);
    dashBtn.addEventListener('click', function () { openDashboard('overview'); });

    var themeBtn = document.createElement('button');
    themeBtn.type = 'button';
    themeBtn.className = 'nxup-dock-btn';
    themeBtn.id = 'nxup-open-themes';
    themeBtn.title = 'Change background';
    themeBtn.setAttribute('aria-label', 'Change background');
    themeBtn.innerHTML = svgIcon('palette', 18);
    themeBtn.addEventListener('click', function () { openThemePicker(); });

    var topBtn = document.createElement('button');
    topBtn.type = 'button';
    topBtn.className = 'nxup-dock-btn';
    topBtn.id = 'nxup-top';
    topBtn.title = 'Back to top';
    topBtn.setAttribute('aria-label', 'Back to top');
    topBtn.innerHTML = svgIcon('arrow_upward', 18);
    topBtn.addEventListener('click', scrollToTop);

    dock.appendChild(paletteBtn);
    dock.appendChild(dashBtn);
    dock.appendChild(themeBtn);
    dock.appendChild(topBtn);
    document.body.appendChild(dock);
  }

  /* ------------------------------------------------------------------ */
  /* Scroll helpers                                                      */
  /* ------------------------------------------------------------------ */
  function scrollBox() {
    var main = document.querySelector('.main-content');
    if (main) {
      try {
        var st = window.getComputedStyle(main);
        if (st && (st.overflowY === 'auto' || st.overflowY === 'scroll')) return main;
      } catch (e) {}
    }
    return null;
  }

  function scrollTopValue() {
    var box = scrollBox();
    if (box) return box.scrollTop || 0;
    return window.scrollY || document.documentElement.scrollTop || 0;
  }

  function scrollToTop() {
    var box = scrollBox();
    if (box && typeof box.scrollTo === 'function') {
      box.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function wireBackToTop() {
    var btn = document.getElementById('nxup-top');
    if (!btn) return;

    function sync() {
      var over = scrollTopValue() > 380;
      btn.classList.toggle('nxup-show', over);
      btn.tabIndex = over ? 0 : -1;
    }

    var box = scrollBox();
    if (box) box.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync, { passive: true });
    sync();
  }

  /* ------------------------------------------------------------------ */
  /* Themes                                                             */
  /* ------------------------------------------------------------------ */
  /* The catalog and saved choice live in appearance/theme-engine.js (NXThemes) so
     the Settings picker and the dashboard can never drift apart again. */
  function applyTheme(id, opts) {
    opts = opts || {};
    var key = id || 'purple';

    if (window.NXThemes && typeof window.NXThemes.apply === 'function') {
      key = window.NXThemes.apply(id, { persist: !opts.silent });
    }

    state.theme = key;
    write(KEY.theme, key);

    if (!opts.silent) {
      var theme = window.NXThemes && window.NXThemes.get ? window.NXThemes.get(key) : null;
      if (!Array.isArray(state.stats.themes)) state.stats.themes = [];
      var firstUse = state.stats.themes.indexOf(key) === -1;
      if (firstUse) state.stats.themes.push(key);
      state.stats.themeChanged = true;
      saveStats();
      if (firstUse) {
        addXp(10);
        toast('palette', 'Theme changed: ' + (theme ? theme.name : key), 'New theme found', '+10 XP');
      } else {
        toast('palette', 'Theme changed: ' + (theme ? theme.name : key), 'Saved for next time', '');
      }
      checkAchievements();
    }
  }

  var lastLevelToast = 0;

  function announceLevelUp(beforeLevel) {
    var after = levelInfo(state.xp).level;
    if (after <= beforeLevel) return;
    if (Date.now() - lastLevelToast < 1500) return;
    lastLevelToast = Date.now();
    toast('emoji_events', 'Level up!', 'You reached level ' + after + '.', '');
    confetti();
  }

  function addXp(amount, opts) {
    amount = num(amount, 0);
    if (!amount) return;
    var beforeLevel = levelInfo(state.xp).level;
    var day = dayKey(new Date());
    if (state.stats.xpDay !== day) {
      state.stats.xpDay = day;
      state.stats.xpToday = 0;
    }
    state.xp += amount;
    state.stats.xpToday = num(state.stats.xpToday, 0) + amount;
    write(KEY.xp, state.xp);
    saveStats();
    updateLevelChip();
    if (!opts || !opts.silent) announceLevelUp(beforeLevel);
  }

  /* ------------------------------------------------------------------ */
  /* Launch tracking                                                     */
  /* ------------------------------------------------------------------ */
  var PALETTE_XP_DONE = false;

  function validGameId(id) {
    if (id === null || id === undefined) return false;
    var value = String(id).trim();
    return value !== '' && !/^(null|undefined|nan)$/i.test(value);
  }

  /* A saved history entry can point at a game that is no longer playable (a
   * down game or one taken out of the library). Those entries are left out of
   * the continue-playing rail and the palette instead of showing a card that
   * only goes back to the home page. */
  function availableGameId(id) {
    if (!validGameId(id)) return false;
    try {
      if (typeof _0xData !== 'undefined' && Array.isArray(_0xData)) {
        for (var i = 0; i < _0xData.length; i++) {
          var g = _0xData[i];
          if (!g || String(g.id) !== String(id)) continue;
          if (g.linkOnly) return false;
          if (typeof nxGameOutOfOrder === 'function' && nxGameOutOfOrder(g)) return false;
          return !!(g.url || g.jsbin || g.isEmbedCode);
        }
        return false;
      }
    } catch (e) { /* fall through to the cache */ }
    return !!gameById(id);
  }

  /* Link-only cards open a shop page, so they are not games the visitor
     played. Check _0xData directly: the filtered cache no longer contains
     these cards, so gameById() cannot see the flag. */
  function isLinkOnlyId(id) {
    try {
      if (typeof _0xData !== 'undefined' && Array.isArray(_0xData)) {
        for (var i = 0; i < _0xData.length; i++) {
          var g = _0xData[i];
          if (g && String(g.id) === String(id)) return !!g.linkOnly;
        }
      }
    } catch (e) {}
    return false;
  }

  function recordLaunch(id) {
    if (!validGameId(id)) return;
    id = String(id);
    if (isLinkOnlyId(id)) return;
    var game = gameById(id);
    var nowDate = new Date();
    var now = nowDate.getTime();
    var hour = nowDate.getHours();
    var today = dayKey(nowDate);
    var st = state.stats;

    st.launches = num(st.launches, 0) + 1;
    var isNew = !st.unique[id];
    st.unique[id] = num(st.unique[id], 0) + 1;

    if (!st.daily || st.daily.day !== today) st.daily = { day: today, ids: {} };
    if (!st.daily.ids || typeof st.daily.ids !== 'object') st.daily.ids = {};
    st.daily.ids[id] = 1;

    if (nowDate.getDay() === 0 || nowDate.getDay() === 6) {
      st.weekendLaunches = num(st.weekendLaunches, 0) + 1;
    }

    var rec = st.perGame[id];
    if (!rec || typeof rec !== 'object') rec = st.perGame[id] = { title: id, image: '', count: 0, ms: 0 };
    rec.count = num(rec.count, 0) + 1;
    rec.lastPlayed = now;
    if (game) {
      rec.title = game.title;
      if (game.image) rec.image = game.image;
    }

    if (hour < 4) st.nightOwl = true;
    if (hour >= 5 && hour < 8) st.earlyBird = true;

    var history = Array.isArray(st.history) ? st.history : [];
    history = history.filter(function (h) { return h && String(h.id) !== id; });
    history.unshift({ id: id, title: rec.title, image: rec.image, ts: now });
    st.history = history.slice(0, 12);

    saveStats();
    write(KEY.play, { id: id, ts: now });

    if (isNew) {
      addXp(25);
      toast('sports_esports', 'New game: ' + rec.title, 'First time playing this one', '+25 XP');
    } else {
      addXp(5);
    }

    var pick = dailyPick();
    if (pick && String(pick.id) === id && state.stats.dailyPickDay !== today) {
      state.stats.dailyPickDay = today;
      state.stats.dailyPicks = num(state.stats.dailyPicks, 0) + 1;
      saveStats();
      addXp(20);
      toast('gps_fixed', "Daily item opened", '+20 point bonus', '+20 points');
    }

    checkAchievements();
    renderDailyPick();
    renderRail();
  }

  function hookLaunch() {
    if (typeof window.launchGame !== 'function') return false;
    if (window.launchGame.__nxupHooked) return true;

    var original = window.launchGame;
    var wrapped = function (gameId) {
      try { recordLaunch(gameId); } catch (e) {}
      return original.apply(this, arguments);
    };
    wrapped.__nxupHooked = true;

    try {
      window.launchGame = wrapped;
    } catch (e) {
      return false;
    }
    return true;
  }

  function launchGameSafe(id) {
    id = String(id);
    if (typeof window.launchGame === 'function') {
      try {
        window.launchGame(id);
        return true;
      } catch (e) {}
    }
    var card = document.querySelector('.game-card[data-game-id="' + id.replace(/"/g, '\\"') + '"]');
    if (card) {
      card.click();
      return true;
    }
    toast('warning', 'Could not open that game', 'Reload the page and try again');
    return false;
  }

  function randomGame() {
    var list = gameCache.list.length ? gameCache.list : refreshGames().list;
    if (!list.length) return false;
    var lastId = state.stats.history[0] ? String(state.stats.history[0].id) : '';
    var pool = list.filter(function (g) { return g.id !== lastId; });
    if (!pool.length) pool = list;
    var launched = launchGameSafe(pool[Math.floor(Math.random() * pool.length)].id);
    if (launched) {
      state.stats.usedRandom = true;
      saveStats();
      checkAchievements();
    }
    return launched;
  }

  function creditPlayTime() {
    var session = read(KEY.play, null);
    if (!session || !session.ts) return;
    remove(KEY.play);

    var delta = Date.now() - num(session.ts, 0);
    if (delta < 15000 || delta > 6 * 60 * 60 * 1000) return;

    var capped = Math.min(delta, 4 * 60 * 60 * 1000);
    state.stats.playMs = num(state.stats.playMs, 0) + capped;
    state.stats.sessions = num(state.stats.sessions, 0) + 1;
    state.stats.longestSessionMs = Math.max(num(state.stats.longestSessionMs, 0), capped);

    var rec = state.stats.perGame[String(session.id)];
    if (rec && typeof rec === 'object') rec.ms = num(rec.ms, 0) + capped;

    var today = dayKey(new Date());
    if (state.stats.playXpDay !== today) {
      state.stats.playXpDay = today;
      state.stats.playXpToday = 0;
    }
    var earned = Math.floor(capped / (5 * 60 * 1000));
    var left = Math.max(0, 60 - num(state.stats.playXpToday, 0));
    var gain = Math.min(earned, left);
    if (gain > 0) {
      state.stats.playXpToday = num(state.stats.playXpToday, 0) + gain;
      addXp(gain);
      toast('timer', 'Play time rewarded', formatTime(capped) + ' played', '+' + gain + ' XP');
    }
    saveStats();
    checkAchievements();
  }

  /* ------------------------------------------------------------------ */
  /* Daily streak + favorites                                            */
  /* ------------------------------------------------------------------ */
  function dayKey(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function syncStreak() {
    var today = dayKey(new Date());
    if (state.streak.day === today) return;

    var yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    var count = state.streak.day === dayKey(yesterday) ? num(state.streak.count, 0) + 1 : 1;

    state.streak = { day: today, count: count };
    state.stats.bestStreak = Math.max(num(state.stats.bestStreak, 0), count);
    state.stats.daysVisited = num(state.stats.daysVisited, 0) + 1;
    write(KEY.streak, state.streak);
    saveStats();

    var bonus = 20 + Math.min(10, count) * 5;
    var nextBonus = 20 + Math.min(10, count + 1) * 5;
    addXp(bonus);
    toast('local_fire_department', 'Day ' + count + ' streak', 'Come back tomorrow for +' + nextBonus + ' XP', '+' + bonus + ' XP');
    checkAchievements();
  }

  function syncFavorites() {
    var list = [];
    try {
      var parsed = JSON.parse(localStorage.getItem('nullx_favorites_arr') || '[]');
      if (Array.isArray(parsed)) list = parsed;
    } catch (e) {}
    var count = list.length;
    var previous = num(state.stats.favs, 0);

    if (count === previous) return;

    state.stats.favs = count;
    saveStats();

    if (count > previous) {
      var gained = count - previous;
      addXp(5 * gained);
      toast('star', gained === 1 ? 'Favorite added' : gained + ' favorites added', 'Saved in your library', '+' + (5 * gained) + ' XP');
    }
    checkAchievements();
  }

  /* ------------------------------------------------------------------ */
  /* Recently opened rail                                               */
  /* ------------------------------------------------------------------ */
  var railEl = null;

  function buildRail() {
    if (document.getElementById('nxup-rail')) { railEl = document.getElementById('nxup-rail'); return; }

    var anchor = document.querySelector('.random-section');
    if (!anchor || !anchor.parentNode) return;

    railEl = document.createElement('section');
    railEl.id = 'nxup-rail';
    railEl.setAttribute('aria-label', 'Recently opened');

    var daily = document.createElement('div');
    daily.className = 'nxup-daily';
    daily.id = 'nxup-daily';
    railEl.appendChild(daily);

    var head = document.createElement('div');
    head.className = 'nxup-rail-head';

    var title = document.createElement('h3');
    title.className = 'nxup-rail-title';
    title.innerHTML = '<i class="fas fa-clock-rotate-left" aria-hidden="true"></i> Recently opened';
    head.appendChild(title);

    var clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'nxup-link';
    clear.id = 'nxup-rail-clear';
    clear.textContent = 'Clear';
    clear.addEventListener('click', function () {
      state.stats.history = [];
      saveStats();
      renderRail();
      toast('cleaning_services', 'Recent list cleared', 'It will fill up again as you open items');
    });
    head.appendChild(clear);

    railEl.appendChild(head);

    var list = document.createElement('div');
    list.className = 'nxup-rail-list';
    railEl.appendChild(list);

    anchor.parentNode.insertBefore(railEl, anchor);
    renderDailyPick();
    renderRail();
    updateRailVisibility();

    try {
      var observer = new MutationObserver(updateRailVisibility);
      var hero = document.getElementById('heroSection');
      if (hero) observer.observe(hero, { attributes: true, attributeFilter: ['style', 'class'] });
      observer.observe(anchor, { attributes: true, attributeFilter: ['style', 'class'] });
    } catch (e) {}
  }

  function dailyPick() {
    var list = gameCache.list.length ? gameCache.list : refreshGames().list;
    if (!list.length) return null;
    var key = dayKey(new Date());
    var hash = 0;
    for (var i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) % 100000;
    return list[hash % list.length];
  }

  function renderDailyPick() {
    var box = document.getElementById('nxup-daily');
    if (!box) return;
    var game = dailyPick();
    if (!game) { box.style.display = 'none'; return; }

    box.style.display = 'flex';
    box.innerHTML = '';

    var thumb = document.createElement('div');
    thumb.className = 'nxup-daily-thumb';
    if (game.image) {
      var img = document.createElement('img');
      img.src = game.image;
      img.alt = '';
      img.loading = 'lazy';
      thumb.appendChild(img);
    } else {
      thumb.textContent = String(game.title || '?').substring(0, 2).toUpperCase();
    }
    box.appendChild(thumb);

    var playedToday = state.stats.dailyPickDay === dayKey(new Date());

    var text = document.createElement('div');
    text.className = 'nxup-daily-text';
    var small = document.createElement('small');
    small.textContent = playedToday ? "Daily item · bonus collected" : "Daily item · +20 point bonus";
    var strong = document.createElement('strong');
    strong.textContent = game.title;
    text.appendChild(small);
    text.appendChild(strong);
    box.appendChild(text);

    var play = document.createElement('button');
    play.type = 'button';
    play.className = 'nxup-daily-play';
    play.textContent = playedToday ? 'Open again' : 'Open';
    play.setAttribute('aria-label', 'Open ' + game.title);
    play.addEventListener('click', function () { launchGameSafe(game.id); });
    box.appendChild(play);
  }

  function renderRail() {
    if (!railEl) return;
    var list = railEl.querySelector('.nxup-rail-list');
    if (!list) return;

    list.innerHTML = '';
    var history = Array.isArray(state.stats.history) ? state.stats.history : [];

    // Older builds could persist a launch with a null/undefined id. Drop those
    // entries instead of rendering a broken "Play null" card.
    var clean = history.filter(function (item) { return item && availableGameId(item.id); });
    if (clean.length !== history.length) {
      state.stats.history = clean;
      saveStats();
    }
    history = clean;

    history.slice(0, 12).forEach(function (item) {
      if (!item || !validGameId(item.id)) return;
      var game = gameById(item.id);
      var title = (game && game.title) || item.title || String(item.id);
      var image = (game && game.image) || item.image || '';

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nxup-rail-item';
      btn.title = 'Play ' + title;
      btn.setAttribute('aria-label', 'Open ' + title);

      if (image) {
        var img = document.createElement('img');
        img.src = image;
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.addEventListener('error', function () {
          img.style.display = 'none';
          btn.insertBefore(fallback(title), btn.firstChild);
        });
        btn.appendChild(img);
      } else {
        btn.appendChild(fallback(title));
      }

      var label = document.createElement('span');
      label.textContent = title;
      btn.appendChild(label);

      btn.addEventListener('click', function () { launchGameSafe(item.id); });
      list.appendChild(btn);
    });

    updateRailVisibility();
  }

  function fallback(title) {
    var el = document.createElement('div');
    el.className = 'nxup-rail-fallback';
    el.textContent = String(title || '?').substring(0, 2).toUpperCase();
    return el;
  }

  function updateRailVisibility() {
    if (!railEl) return;
    var history = Array.isArray(state.stats.history) ? state.stats.history : [];
    history = history.filter(function (item) { return item && availableGameId(item.id); });
    var hero = document.getElementById('heroSection');
    var random = document.querySelector('.random-section');
    var homeVisible = !hero || hero.style.display !== 'none';
    var randomVisible = !random || random.style.display !== 'none';
    var show = (history.length > 0 || !!dailyPick()) && homeVisible && randomVisible;
    railEl.classList.toggle('nxup-visible', show);
  }

  /* ------------------------------------------------------------------ */
  /* Dialogs                                                             */
  /* ------------------------------------------------------------------ */
  var openDialogs = [];
  var bodyOverflowBefore = '';

  function lockBody(lock) {
    if (lock) {
      if (!openDialogs.length) {
        bodyOverflowBefore = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
      }
    } else if (!openDialogs.length) {
      document.body.style.overflow = bodyOverflowBefore || '';
    }
  }

  function openDialog(el, focusTarget) {
    if (!el) return;
    if (openDialogs.indexOf(el) !== -1) return;
    el.classList.add('nxup-open');
    openDialogs.push(el);
    lockBody(true);
    var target = focusTarget || el.querySelector('input, button');
    if (target && typeof target.focus === 'function') {
      setTimeout(function () { try { target.focus(); } catch (e) {} }, 30);
    }
  }

  function closeDialog(el) {
    if (!el) return;
    el.classList.remove('nxup-open');
    var i = openDialogs.indexOf(el);
    if (i !== -1) openDialogs.splice(i, 1);
    lockBody(false);
  }

  function closeTopDialog() {
    if (!openDialogs.length) return false;
    closeDialog(openDialogs[openDialogs.length - 1]);
    return true;
  }

  function dialogShell(id, titleText, bodyHtml) {
    var modal = document.createElement('div');
    modal.className = 'nxup-modal';
    modal.id = id;
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', titleText);
    modal.innerHTML = bodyHtml;
    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeDialog(modal);
    });
    document.body.appendChild(modal);
    return modal;
  }

  /* ------------------------------------------------------------------ */
  /* Dashboard: stats, achievements, themes                              */
  /* ------------------------------------------------------------------ */
  var dashEl = null;
  var dashTab = 'overview';

  function buildDashboard() {
    if (document.getElementById('nxup-dash')) { dashEl = document.getElementById('nxup-dash'); return; }

    dashEl = dialogShell('nxup-dash', 'Your progress',
      '<div class="nxup-card">' +
        '<div class="nxup-head">' +
          '<h2>Your progress</h2>' +
          '<button type="button" class="nxup-close" aria-label="Close">&times;</button>' +
        '</div>' +
        '<div class="nxup-tabs" role="tablist" aria-label="Progress sections">' +
          '<button type="button" class="nxup-tab nxup-active" data-tab="overview" role="tab">Overview</button>' +
          '<button type="button" class="nxup-tab" data-tab="achievements" role="tab">Achievements</button>' +
        '</div>' +
        '<div class="nxup-body nxup-active" data-panel="overview"></div>' +
        '<div class="nxup-body" data-panel="achievements"></div>' +
      '</div>');

    dashEl.querySelector('.nxup-close').addEventListener('click', function () { closeDialog(dashEl); });

    var tabs = dashEl.querySelectorAll('.nxup-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () {
        dashTab = this.getAttribute('data-tab');
        showDashTab(dashTab);
      });
    }

    renderDashboard();
    showDashTab(dashTab);
  }

  function showDashTab(name) {
    if (!dashEl) return;
    dashTab = name;
    var tabs = dashEl.querySelectorAll('.nxup-tab');
    for (var i = 0; i < tabs.length; i++) {
      var isActive = tabs[i].getAttribute('data-tab') === name;
      tabs[i].classList.toggle('nxup-active', isActive);
      tabs[i].setAttribute('aria-selected', isActive ? 'true' : 'false');
    }
    var panels = dashEl.querySelectorAll('.nxup-body[data-panel]');
    for (var j = 0; j < panels.length; j++) {
      panels[j].classList.toggle('nxup-active', panels[j].getAttribute('data-panel') === name);
    }
    if (name === 'achievements') setDockDot(false);
  }

  function openDashboard(tab) {
    if (tab === 'themes') { openThemePicker(); return; }
    if (!dashEl) buildDashboard();
    if (!dashEl) return;
    renderDashboard();
    showDashTab(tab || dashTab || 'overview');
    if (dashTab === 'achievements') setDockDot(false);
    openDialog(dashEl, dashEl.querySelector('.nxup-close'));
  }

  function renderDashboardIfOpen() {
    if (dashEl && openDialogs.indexOf(dashEl) !== -1) renderDashboard();
  }

  function esc(text) {
    return String(text === undefined || text === null ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatTime(ms) {
    ms = num(ms, 0);
    if (ms < 60000) return '—';
    var mins = Math.round(ms / 60000);
    if (mins < 60) return mins + 'm';
    var hours = Math.floor(mins / 60);
    var rest = mins % 60;
    return hours + 'h' + (rest ? ' ' + rest + 'm' : '');
  }

  function renderDashboard() {
    if (!dashEl) return;
    var info = levelInfo(state.xp);
    var st = state.stats;
    var unlocked = Object.keys(state.ach).length;
    var total = ACHIEVEMENTS.length;

    var overview = dashEl.querySelector('[data-panel="overview"]');
    if (overview) {
      var topGames = Object.keys(st.perGame).map(function (id) {
        var rec = st.perGame[id] || {};
        return {
          id: id,
          title: rec.title || (gameById(id) && gameById(id).title) || id,
          count: num(rec.count, 0),
          ms: num(rec.ms, 0)
        };
      }).sort(function (a, b) { return b.count - a.count; }).slice(0, 6);

      var max = topGames.reduce(function (m, g) { return Math.max(m, g.count); }, 1);

      var barsHtml = topGames.length
        ? topGames.map(function (g) {
            return '<div class="nxup-bar-row">' +
              '<span class="nxup-name" title="' + esc(g.title) + '">' + esc(g.title) + '</span>' +
              '<span class="nxup-bar-track"><span style="width:' + Math.max(6, Math.round((g.count / max) * 100)) + '%"></span></span>' +
              '<span class="nxup-bar-meta">' + g.count + '× · ' + formatTime(g.ms) + '</span>' +
            '</div>';
          }).join('')
        : '<p class="nxup-muted">No games yet. Launch one and it will show up here.</p>';

      overview.innerHTML =
        '<div class="nxup-hero">' +
          '<div class="nxup-hero-badge"><small>Level</small><strong>' + info.level + '</strong></div>' +
          '<div class="nxup-hero-main">' +
            '<h3>' + info.xp + ' XP total</h3>' +
            '<div class="nxup-progress"><span style="width:' + info.pct.toFixed(1) + '%"></span></div>' +
            '<div class="nxup-muted">' + (info.need ? info.need + ' XP to level ' + (info.level + 1) : 'Max level reached') + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="nxup-stats">' +
          '<div class="nxup-stat"><b>' + st.launches + '</b><span>Games launched</span></div>' +
          '<div class="nxup-stat"><b>' + Object.keys(st.unique).length + '</b><span>Different games</span></div>' +
          '<div class="nxup-stat"><b>' + formatTime(st.playMs) + '</b><span>Time played</span></div>' +
          '<div class="nxup-stat"><b>' + st.favs + '</b><span>Favorites</span></div>' +
          '<div class="nxup-stat"><b>' + state.streak.count + '</b><span>Day streak</span></div>' +
          '<div class="nxup-stat"><b>' + st.bestStreak + '</b><span>Best streak</span></div>' +
          '<div class="nxup-stat"><b>+' + ((st.xpDay === dayKey(new Date())) ? num(st.xpToday, 0) : 0) + '</b><span>XP today</span></div>' +
          '<div class="nxup-stat"><b>' + unlocked + ' / ' + total + '</b><span>Achievements</span></div>' +
        '</div>' +
        '<div class="nxup-how">' +
          '<h3>How XP works</h3>' +
          '<ul>' +
            '<li><b>Play time:</b> 1 XP for every 5 minutes, up to 60 XP a day.</li>' +
            '<li><b>Streaks:</b> 25 XP for the first day in a row, up to 70 XP a day.</li>' +
            '<li><b>New themes:</b> 10 XP the first time you use one.</li>' +
            '<li><b>New games:</b> 25 XP. <b>Favorites:</b> 5 XP. <b>Achievements:</b> bonus XP.</li>' +
          '</ul>' +
        '</div>' +
        '<h3 class="nxup-subhead">Most played</h3>' +
        '<div class="nxup-bars">' + barsHtml + '</div>';
    }

    var achPanel = dashEl.querySelector('[data-panel="achievements"]');
    if (achPanel) {
      var cards = ACHIEVEMENTS.map(function (a) {
        var unlockedAt = state.ach[a.id];
        var when = unlockedAt ? new Date(unlockedAt) : null;
        var dateText = when && !isNaN(when.getTime())
          ? when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
          : '';
        var progressText = '';
        if (!unlockedAt && typeof a.progress === 'function') {
          try {
            var p = a.progress();
            if (p && p.length >= 2) {
              var cur = Math.max(0, Math.floor(num(p[0], 0)));
              var target = Math.max(1, num(p[1], 1));
              progressText = Math.min(cur, target) + ' / ' + target + ' · ';
            }
          } catch (e) { /* ignore a broken progress helper */ }
        }
        return '<div class="nxup-ach' + (unlockedAt ? ' nxup-unlocked' : '') + '">' +
          '<span class="nxup-ach-icon" aria-hidden="true">' + svgIcon(a.icon, 20) + '</span>' +
          '<span class="nxup-ach-text">' +
            '<b>' + esc(a.title) + '</b>' +
            '<small>' + esc(a.desc) + '</small>' +
            '<em>' + (unlockedAt ? 'Unlocked ' + esc(dateText) : progressText + '+' + a.xp + ' XP · locked') + '</em>' +
          '</span>' +
        '</div>';
      }).join('');

      achPanel.innerHTML =
        '<p class="nxup-muted" style="margin-bottom:10px">' + unlocked + ' of ' + total + ' unlocked. Harder ones pay more XP.</p>' +
        '<div class="nxup-ach-grid">' + cards + '</div>';
    }

  }

  /* ------------------------------------------------------------------ */
  /* Keyboard shortcuts sheet                                            */
  /* ------------------------------------------------------------------ */
  var shortcutsEl = null;

  function buildShortcuts() {
    if (document.getElementById('nxup-shortcuts')) { shortcutsEl = document.getElementById('nxup-shortcuts'); return; }

    var rows = [
      ['Ctrl / ⌘ + K', 'Search every game and run commands'],
      ['/', 'Jump to the search box'],
      ['Alt + R', 'Open a random game'],
      ['Alt + L', 'Lock the site'],
      ['?', 'Show this shortcuts list'],
      ['Esc', 'Close any panel'],
      ['Enter / Space', 'Open the focused game card'],
      ['In a game: right-click Back To Home', 'Move the button anywhere'],
      ['In a game: Alt + H', 'Shrink Back To Home to a small icon']
    ];

    shortcutsEl = dialogShell('nxup-shortcuts', 'Keyboard shortcuts',
      '<div class="nxup-card">' +
        '<div class="nxup-head"><h2>Keyboard shortcuts</h2>' +
          '<button type="button" class="nxup-close" aria-label="Close">&times;</button></div>' +
        '<div class="nxup-body">' +
          '<div class="nxup-keys">' +
            rows.map(function (r) {
              return '<div class="nxup-key-row"><span class="nxup-kbd">' + esc(r[0]) + '</span><span>' + esc(r[1]) + '</span></div>';
            }).join('') +
          '</div>' +
          '<p class="nxup-hint">Tip: press Ctrl / ⌘ + K anywhere to search the whole library by typing a few letters.</p>' +
        '</div>' +
      '</div>');

    shortcutsEl.querySelector('.nxup-close').addEventListener('click', function () { closeDialog(shortcutsEl); });
  }

  function openShortcuts() {
    if (!shortcutsEl) buildShortcuts();
    if (!shortcutsEl) return;
    openDialog(shortcutsEl, shortcutsEl.querySelector('.nxup-close'));
    state.helpSeen = true;
    write(KEY.help, true);
    state.stats.usedShortcuts = true;
    saveStats();
    checkAchievements();
  }

  /* ------------------------------------------------------------------ */
  /* Command palette                                                     */
  /* ------------------------------------------------------------------ */
  var paletteEl = null;
  var paletteInput = null;
  var paletteListEl = null;
  var paletteItems = [];
  var paletteIndex = 0;

  function buildPalette() {
    if (document.getElementById('nxup-palette-modal')) {
      paletteEl = document.getElementById('nxup-palette-modal');
      paletteInput = document.getElementById('nxup-palette-input');
      paletteListEl = document.getElementById('nxup-palette-list');
      return;
    }

    paletteEl = dialogShell('nxup-palette-modal', 'Search titles and commands',
      '<div class="nxup-palette">' +
        '<input id="nxup-palette-input" type="text" role="combobox" aria-expanded="true" ' +
          'aria-controls="nxup-palette-list" aria-autocomplete="list" autocomplete="off" spellcheck="false" ' +
          'placeholder="Search titles, or type a command…">' +
        '<div class="nxup-palette-list" id="nxup-palette-list" role="listbox" aria-label="Results"></div>' +
        '<div class="nxup-palette-foot">' +
          '<span><kbd class="nxup-kbd">↑</kbd><kbd class="nxup-kbd">↓</kbd> move</span>' +
          '<span><kbd class="nxup-kbd">Enter</kbd> open</span>' +
          '<span><kbd class="nxup-kbd">Esc</kbd> close</span>' +
        '</div>' +
      '</div>');

    paletteInput = document.getElementById('nxup-palette-input');
    paletteListEl = document.getElementById('nxup-palette-list');

    paletteInput.addEventListener('input', function () {
      renderPalette(paletteInput.value);
    });

    paletteInput.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        movePalette(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        movePalette(-1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        runPaletteSelection();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeDialog(paletteEl);
      }
    });
  }

  function lockSiteNow() {
    state.stats.usedLock = true;
    saveStats();
    checkAchievements();
    if (typeof window.nxLockSite === 'function') {
      window.nxLockSite();
      return;
    }
    // No lock hook on this page yet: behave exactly like pressing Alt + L.
    try {
      document.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'l', altKey: true, bubbles: true, cancelable: true
      }));
    } catch (err) {}
  }

  function paletteActions() {
    return [
      { type: 'action', icon: 'lock', title: 'Lock site', sub: 'Hide everything behind your lock screen', hint: 'Alt+L', run: lockSiteNow },
      { type: 'action', icon: 'casino', title: 'Random game', sub: 'Play something unexpected', run: function () { randomGame(); } },
      { type: 'action', icon: 'insights', title: 'Open my stats', sub: 'Games played, time played, favourites', run: function () { openDashboard('overview'); } },
      { type: 'action', icon: 'emoji_events', title: 'Open achievements', sub: 'See what you have unlocked', run: function () { openDashboard('achievements'); } },
      { type: 'action', icon: 'palette', title: 'Change background', sub: 'All classic and preset backgrounds in one place', run: function () { openThemePicker(); } },
      { type: 'action', icon: 'keyboard', title: 'Keyboard shortcuts', sub: 'Every shortcut in one place', run: function () { openShortcuts(); } },
      { type: 'action', icon: 'star', title: 'Go to favorites', sub: 'Your starred games', run: function () { var b = document.getElementById('nav-favorites'); if (b) b.click(); } },
      { type: 'action', icon: 'videogame_asset', title: 'Browse all games', sub: 'Open the full library', run: function () { var b = document.getElementById('nav-games'); if (b) b.click(); } }
    ];
  }

  function fuzzyScore(query, text) {
    if (!query) return 1;
    var q = query.toLowerCase();
    var t = String(text || '').toLowerCase();
    if (!t) return 0;
    if (t === q) return 120;
    if (t.indexOf(q) === 0) return 100;
    var wordStart = t.indexOf(' ' + q);
    if (wordStart !== -1) return 90;
    if (t.indexOf(q) !== -1) return 70;
    var pos = 0;
    var hits = 0;
    for (var i = 0; i < q.length; i++) {
      var at = t.indexOf(q.charAt(i), pos);
      if (at === -1) return 0;
      pos = at + 1;
      hits++;
    }
    return 20 + Math.min(20, hits);
  }

  function buildResults(query) {
    var q = String(query || '').trim();
    var results = [];

    var actions = paletteActions();
    for (var i = 0; i < actions.length; i++) {
      var a = actions[i];
      var s = fuzzyScore(q, a.title + ' ' + a.sub);
      if (q && !s) continue;
      results.push({ kind: 'action', score: s + (q ? 0 : 30), action: a });
    }

    var games = gameCache.list.length ? gameCache.list : refreshGames().list;
    var gameHits = [];
    for (var j = 0; j < games.length; j++) {
      var g = games[j];
      var gs = fuzzyScore(q, g.title);
      if (!gs && q) gs = fuzzyScore(q, g.desc) * 0.4;
      if (!gs) continue;
      gameHits.push({ kind: 'game', score: gs, game: g });
    }
    gameHits.sort(function (a, b) { return b.score - a.score; });

    if (!q) {
      var recent = (Array.isArray(state.stats.history) ? state.stats.history : [])
        .filter(function (h) { return h && availableGameId(h.id); })
        .slice(0, 4)
        .map(function (h) {
          return { kind: 'game', score: 1, game: gameById(h.id) || { id: h.id, title: h.title, image: h.image, desc: '' } };
        });
      results = recent.concat(results);
    } else {
      results = gameHits.slice(0, 10).concat(results);
    }

    return results.slice(0, 14);
  }

  function renderPalette(query) {
    if (!paletteListEl) return;
    paletteItems = buildResults(query);
    paletteIndex = 0;

    if (!paletteItems.length) {
      paletteListEl.innerHTML = '<div class="nxup-empty">No match for “' + esc(query) + '”.</div>';
      return;
    }

    paletteListEl.innerHTML = paletteItems.map(function (item, i) {
      if (item.kind === 'game') {
        var thumb = item.game.image
          ? '<img class="nxup-result-thumb" src="' + esc(item.game.image) + '" alt="">'
          : '<span class="nxup-result-icon">' + esc(String(item.game.title || '?').substring(0, 2).toUpperCase()) + '</span>';
        return '<div class="nxup-result' + (i === 0 ? ' nxup-sel' : '') + '" role="option" aria-selected="' + (i === 0) + '" data-index="' + i + '">' +
          thumb +
          '<span class="nxup-result-text"><span class="nxup-result-title">' + esc(item.game.title) + '</span>' +
          '<span class="nxup-result-sub">' + esc(String(item.game.desc || 'Game').substring(0, 80)) + '</span></span>' +
          '<span class="nxup-result-tag">Play</span>' +
        '</div>';
      }
      return '<div class="nxup-result' + (i === 0 ? ' nxup-sel' : '') + '" role="option" aria-selected="' + (i === 0) + '" data-index="' + i + '">' +
        '<span class="nxup-result-icon" aria-hidden="true">' + svgIcon(item.action.icon, 18) + '</span>' +
        '<span class="nxup-result-text"><span class="nxup-result-title">' + esc(item.action.title) + '</span>' +
        '<span class="nxup-result-sub">' + esc(item.action.sub) + '</span></span>' +
        '<span class="nxup-result-tag">' + esc(item.action.hint || 'Action') + '</span>' +
      '</div>';
    }).join('');

    var rows = paletteListEl.querySelectorAll('.nxup-result');
    for (var i = 0; i < rows.length; i++) {
      rows[i].addEventListener('click', function () {
        paletteIndex = Number(this.getAttribute('data-index')) || 0;
        runPaletteSelection();
      });
      rows[i].addEventListener('mousemove', function () {
        var idx = Number(this.getAttribute('data-index')) || 0;
        if (idx !== paletteIndex) setPaletteIndex(idx, false);
      });
    }
  }

  function setPaletteIndex(index, scroll) {
    if (!paletteItems.length) return;
    paletteIndex = (index + paletteItems.length) % paletteItems.length;
    var rows = paletteListEl.querySelectorAll('.nxup-result');
    for (var i = 0; i < rows.length; i++) {
      var active = i === paletteIndex;
      rows[i].classList.toggle('nxup-sel', active);
      rows[i].setAttribute('aria-selected', active ? 'true' : 'false');
      if (active && scroll !== false && typeof rows[i].scrollIntoView === 'function') {
        rows[i].scrollIntoView({ block: 'nearest' });
      }
    }
  }

  function movePalette(delta) {
    setPaletteIndex(paletteIndex + delta, true);
  }

  function runPaletteSelection() {
    var item = paletteItems[paletteIndex];
    if (!item) return;
    closeDialog(paletteEl);
    setTimeout(function () {
      if (item.kind === 'game') launchGameSafe(item.game.id);
      else if (item.action && typeof item.action.run === 'function') item.action.run();
    }, 20);
  }

  function openPalette() {
    if (!paletteEl) buildPalette();
    if (!paletteEl) return;
    openDialogs.slice().forEach(function (el) {
      if (el !== paletteEl) closeDialog(el);
    });
    refreshGames();
    if (paletteInput) paletteInput.value = '';
    renderPalette('');
    openDialog(paletteEl, paletteInput);
    state.stats.usedPalette = true;
    saveStats();
    checkAchievements();
  }

  /* ------------------------------------------------------------------ */
  /* Global keyboard                                                     */
  /* ------------------------------------------------------------------ */
  function isTypingTarget(el) {
    if (!el || !el.tagName) return false;
    var tag = el.tagName.toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
  }

  function wireKeyboard() {
    document.addEventListener('keydown', function (e) {
      var typing = isTypingTarget(e.target);

      if ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key).toLowerCase() === 'k') {
        e.preventDefault();
        if (paletteEl && openDialogs.indexOf(paletteEl) !== -1) closeDialog(paletteEl);
        else openPalette();
        return;
      }

      if (typing) return;

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        openShortcuts();
        return;
      }

      if (e.key === '/') {
        var search = document.getElementById('searchBar');
        if (search) {
          e.preventDefault();
          search.focus();
          try { search.select(); } catch (err) {}
        }
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && String(e.key).toLowerCase() === 'r') {
        e.preventDefault();
        randomGame();
        return;
      }

      if (e.key === 'Escape') {
        if (closeTopDialog()) e.preventDefault();
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Stylesheet guard: load the CSS even if the <link> was forgotten      */
  /* ------------------------------------------------------------------ */
  function ensureStyles() {
    if (document.querySelector('link[data-nxup-style]')) return;
    var existing = document.querySelector('link[href*="extra-features.css"]');
    if (existing) {
      existing.setAttribute('data-nxup-style', '');
      return;
    }
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/study-styles/extra-features.css';
    link.setAttribute('data-nxup-style', '');
    document.head.appendChild(link);
  }

  /* ------------------------------------------------------------------ */
  /* Init                                                                */
  /* ------------------------------------------------------------------ */
  function boot() {
    if (document.getElementById('nxup-dock')) return;

    ensureStyles();
    refreshGames();

    // 1. Restore the shared background choice before anything is painted twice.
    applyTheme(window.NXThemes ? window.NXThemes.current() : state.theme, { silent: true });

    // 2. Credit the last play session, then daily streak + favorites.
    try { creditPlayTime(); } catch (e) {}
    try { syncStreak(); } catch (e) {}
    try { syncFavorites(); } catch (e) {}

    // 3. UI
    buildLevelChip();
    buildDock();
    buildRail();
    buildDashboard();
    buildShortcuts();
    buildPalette();
    wireBackToTop();
    wireKeyboard();

    // 4. Remember launches (study-app.js defines launchGame as a global function).
    var tries = 0;
    (function waitForLaunch() {
      if (hookLaunch() || tries++ > 40) return;
      setTimeout(waitForLaunch, 250);
    })();

    // 5. Favorites can change while the page is open (right-click menu).
    setInterval(function () {
      if (document.hidden) return;
      try { syncFavorites(); } catch (e) {}
    }, 3000);
    window.addEventListener('focus', function () {
      try { syncFavorites(); } catch (e) {}
    });

    // 6. First-time visitors get a small hello instead of a silent feature.
    if (!state.helpSeen) {
      setTimeout(function () {
        toast('waving_hand', 'New here? Press Ctrl + K', 'Search any game instantly. Press ? for shortcuts.', '');
      }, 1600);
    }

    checkAchievements();
    updateLevelChip();
    updateRailVisibility();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  // Small public handle so future scripts / the console can poke at it.
  window.NXUpgrade = {
    version: '1.1.2',
    openPalette: openPalette,
    openDashboard: openDashboard,
    openShortcuts: openShortcuts,
    applyTheme: applyTheme,
    state: state,
    achievements: ACHIEVEMENTS
  };
})();
