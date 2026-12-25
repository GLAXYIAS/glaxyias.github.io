/* Some old Flash pages ask Ruffle to open the placeholder "$1" instead of the
 * real .swf file. The real file is still listed in the page's <embed> or
 * <object> tag, so use that. Runs only on game pages and only when Ruffle has
 * not drawn anything yet. */
(function () {
  'use strict';
  if (!/^\/(?:UBG\/)?(?:g|Games)\//i.test(window.location.pathname || '')) return;

  var holder = document.querySelector('embed[src*=".swf" i], object[data*=".swf" i]');
  var swf = holder ? (holder.src || holder.data) : '';
  if (!swf) {
    var param = document.querySelector('param[name="movie" i]');
    if (param && /\.swf/i.test(param.value || '')) {
      try { swf = new URL(param.value, document.baseURI).href; } catch (e) { swf = param.value; }
    }
  }
  if (!swf) return;

  var started = false;
  var waits = 0;

  function drawn(player) {
    try {
      var list = [];
      if (player.shadowRoot) list = list.concat(Array.prototype.slice.call(player.shadowRoot.querySelectorAll('canvas')));
      list = list.concat(Array.prototype.slice.call(player.querySelectorAll('canvas')));
      for (var i = 0; i < list.length; i++) {
        if (list[i].width > 1 && list[i].height > 1) return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }

  function tryLoad() {
    var player = document.querySelector('ruffle-player');
    if (!player || typeof player.load !== 'function') {
      // Ruffle has not finished starting yet. Wait for it, but never load twice.
      if (waits < 10) { waits += 1; window.setTimeout(tryLoad, 500); }
      return;
    }
    if (started || drawn(player)) return;
    started = true;
    try { player.load(swf); } catch (e) {}
  }

  if (document.readyState === 'complete') window.setTimeout(tryLoad, 800);
  else window.addEventListener('load', function () { window.setTimeout(tryLoad, 800); });
})();
