/**
 * Force Unity / WebGL games to open in a real tab (not the about:blank iframe).
 */
(function () {
  'use strict';

  var UNITY_IDS = {
    cloverpit: 1,
    'clover-pit': 1,
    b_ft: 1,
    bulletforce: 1,
    'bullet-force': 1,
    superhot: 1,
    ultrakill: 1,
    slope: 1,
    'slope-plus': 1,
    backrooms: 1,
    trucksim: 1,
    carcrash3: 1,
    arenaking: 1,
    AOC: 1,
    BSV: 1,
    ASRP: 1,
    'crazy-cattle-3d': 1,
    'cannon-balls-3d': 1,
    polytrack: 1,
    'moto-x3m': 1,
    motox3m: 1,
    bitlife: 1,
    'bit-life': 1,
    blockblast: 1,
    'block-blast': 1,
    ahoysurvival: 1,
    clickerobby: 1,
    ragdrop: 1,
    skinwalker: 1,
    tungbaldibasics: 1,
    'adventure-capitalist': 1,
    'adventure capitalist': 1,
    'ragdoll-drop': 1,
    'ragdoll drop': 1
  };

  function isUnityGame(gameId, game) {
    var id = String(gameId || '').toLowerCase();
    if (UNITY_IDS[gameId] || UNITY_IDS[id]) return true;
    if (!game) return false;
    var blob = [game.id, game.title, game.url, game.desc].join(' ').toLowerCase();
    if (blob.indexOf('unity') !== -1) return true;
    if (blob.indexOf('bullet force') !== -1) return true;
    if (blob.indexOf('/games/bulletforce') !== -1) return true;
    return false;
  }

  function resolveSrc(game) {
    if (!game) return null;
    if (game.isEmbedCode && game.jsbin) return String(game.jsbin);
    var raw = String(game.url || '');
    if (/^https?:\/\//i.test(raw)) return raw;
    var siteOrigin = (location.origin || 'https://glaxyias.github.io').replace(/\/$/, '');
    if (raw.indexOf('/') === 0) return siteOrigin + raw;
    var root = siteOrigin + '/';
    return root + raw.replace(/^\.\.\//, '').replace(/^\//, '');
  }

  function patch() {
    if (typeof window.launchGame !== 'function') return false;
    if (window.launchGame.__unityPatched) return true;

    var orig = window.launchGame;
    window.launchGame = function (gameId) {
      if (!window.NXAuth || !window.NXAuth.isSignedIn()) {
        if (window.NXAuth) window.NXAuth.open('Sign in to continue.');
        return;
      }
      var game = null;
      try {
        if (typeof _0xData !== 'undefined' && Array.isArray(_0xData)) {
          game = _0xData.find(function (g) { return g && g.id === gameId; });
        }
      } catch (e) {}

      if (isUnityGame(gameId, game) || (game && game.noIframe)) {
        var src = resolveSrc(game) || (location.origin + '/lessons/' + gameId + '/index.html');
        console.log('[unity-fix] Opening Unity game directly:', src);
        var w = window.open(src, '_blank');
        if (!w) window.location.href = src;
        return;
      }
      return orig.apply(this, arguments);
    };
    window.launchGame.__unityPatched = true;
    console.log('[unity-fix] launchGame patched');
    return true;
  }

  if (!patch()) {
    var n = 0;
    var t = setInterval(function () {
      n++;
      if (patch() || n > 80) clearInterval(t);
    }, 100);
  }
})();
