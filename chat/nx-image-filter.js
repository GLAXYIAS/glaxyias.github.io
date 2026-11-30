/* nx-image-filter.js
 * A basic on-device check that hides likely-nude photos in chat.
 *
 * Every chat picture is drawn to a tiny canvas and sampled on the viewer's
 * own device. If skin-coloured pixels fill most of the picture (and most of
 * the middle of it), the image is blurred and a "click to view" button is
 * put under it. Nothing is uploaded anywhere and no account is involved.
 *
 * This is a rough visual check, not a trained model: it can miss photos and
 * can flag a close-up that is not nude. Anything flagged can be opened in one
 * click, and the choice is remembered for the rest of the visit.
 */
(function () {
    'use strict';

    var SKIP_SHORT_SIDE = 100;      // ignore icons, emoji and tiny thumbnails
    var SAMPLE_MAX = 72;            // analysis size; small enough to be instant
    var MIN_SKIN_WHOLE = 0.30;      // share of the whole picture
    var MIN_SKIN_CENTER = 0.34;     // share of the middle area
    var CACHE_LIMIT = 300;
    var REVEAL_LIMIT = 120;

    var verdicts = new Map();       // image src -> true (flag) / false (clear)
    var revealed = new Set();      // src the viewer chose to open
    var hidden = new Set();        // src currently blurred on screen

    function sameOrigin(src) {
        if (/^data:image\//i.test(src) || /^blob:/i.test(src)) return true;
        try {
            var url = new URL(src, window.location.href);
            return url.origin === window.location.origin;
        } catch (err) {
            return false;
        }
    }

    function skinLike(r, g, b) {
        var max = Math.max(r, g, b);
        var min = Math.min(r, g, b);
        if (max - min <= 12) return false;          // greys and near-greys
        if (!(r > 60 && g > 30 && b > 15 && r >= g && r > b)) return false;
        // YCbCr skin window, the common range used for this kind of check.
        var cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        var cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        return cb >= 72 && cb <= 140 && cr >= 128 && cr <= 185;
    }

    function looksNude(img) {
        var w = img.naturalWidth || 0;
        var h = img.naturalHeight || 0;
        if (!w || !h || Math.min(w, h) < SKIP_SHORT_SIDE) return false;

        var scale = Math.min(1, SAMPLE_MAX / Math.max(w, h));
        var sw = Math.max(10, Math.round(w * scale));
        var sh = Math.max(10, Math.round(h * scale));

        var canvas = document.createElement('canvas');
        canvas.width = sw;
        canvas.height = sh;
        var ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return false;

        try {
            ctx.drawImage(img, 0, 0, sw, sh);
            var pixels = ctx.getImageData(0, 0, sw, sh).data;
            var skin = 0;
            var counted = 0;
            var centerSkin = 0;
            var centerCounted = 0;
            var x0 = Math.floor(sw * 0.18);
            var x1 = Math.ceil(sw * 0.82);
            var y0 = Math.floor(sh * 0.12);
            var y1 = Math.ceil(sh * 0.88);

            for (var y = 0; y < sh; y++) {
                for (var x = 0; x < sw; x++) {
                    var i = (y * sw + x) * 4;
                    if (pixels[i + 3] < 40) continue;   // transparent
                    counted++;
                    var inCenter = x >= x0 && x < x1 && y >= y0 && y < y1;
                    if (inCenter) centerCounted++;
                    if (skinLike(pixels[i], pixels[i + 1], pixels[i + 2])) {
                        skin++;
                        if (inCenter) centerSkin++;
                    }
                }
            }

            if (counted < 144) return false;
            var wholeShare = skin / counted;
            var centerShare = centerCounted ? centerSkin / centerCounted : 0;
            return wholeShare >= MIN_SKIN_WHOLE && centerShare >= MIN_SKIN_CENTER;
        } catch (err) {
            // A picture from another site cannot be sampled. Leave it alone.
            return false;
        }
    }

    function remember(src, flag) {
        if (!src) return;
        if (verdicts.size >= CACHE_LIMIT) {
            var oldest = verdicts.keys().next();
            if (!oldest.done) verdicts.delete(oldest.value);
        }
        verdicts.set(src, flag);
    }

    function sourceOf(img) {
        return img.getAttribute('data-full-src') || img.src || '';
    }

    function revealImage(img) {
        var note = img.nextElementSibling;
        img.classList.remove('nx-image-blurred');
        img.removeAttribute('aria-label');
        img.dataset.nxHidden = '0';
        hidden.delete(sourceOf(img));
        if (note && note.classList && note.classList.contains('nx-image-reveal')) {
            note.parentNode && note.parentNode.removeChild(note);
        }
        if (revealed.size >= REVEAL_LIMIT) {
            var first = revealed.values().next();
            if (!first.done) revealed.delete(first.value);
        }
        revealed.add(sourceOf(img));
    }

    function revealEverywhere(src) {
        if (!src) return;
        var list = document.querySelectorAll('img.chat-attached-image');
        for (var i = 0; i < list.length; i++) {
            if (sourceOf(list[i]) === src && list[i].dataset.nxHidden === '1') {
                revealImage(list[i]);
            }
        }
        hidden.delete(src);
    }

    function hideImage(img) {
        if (img.dataset.nxHidden === '1') return;
        img.dataset.nxHidden = '1';
        img.classList.add('nx-image-blurred');
        img.setAttribute('aria-label', 'Possible nudity: image hidden until you choose to view it');

        var src = sourceOf(img);
        hidden.add(src);

        var note = document.createElement('button');
        note.type = 'button';
        note.className = 'nx-image-reveal';
        note.textContent = 'Possible nudity — click to view';
        note.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            revealImage(img);
        });

        if (img.parentNode) img.parentNode.insertBefore(note, img.nextSibling);
    }

    function inspect(img) {
        if (!img || img.dataset.nxChecked === '1') return;
        img.dataset.nxChecked = '1';

        var src = sourceOf(img);
        if (!src || revealed.has(src) || !sameOrigin(src)) return;

        if (verdicts.has(src)) {
            if (verdicts.get(src)) hideImage(img);
            return;
        }

        function run() {
            if (!img.naturalWidth) return;
            var flagged = looksNude(img);
            remember(src, flagged);
            if (flagged) hideImage(img);
        }

        if (img.complete && img.naturalWidth) {
            run();
        } else {
            img.addEventListener('load', run, { once: true });
        }
    }

    function scan(root) {
        if (!root || root.nodeType !== 1) return;
        if (root.matches && root.matches('img.chat-attached-image')) inspect(root);
        if (!root.querySelectorAll) return;
        var found = root.querySelectorAll('img.chat-attached-image');
        for (var i = 0; i < found.length; i++) inspect(found[i]);
    }

    /* A blurred picture can still be clicked. Rather than opening the full
     * picture in the lightbox, that first click just uncovers the thumbnail. */
    function guardLightbox() {
        var base = window.openImageLightbox;
        if (typeof base !== 'function' || base.__nxImageGuard) return;
        var wrapped = function (src) {
            var full = String(src == null ? '' : src);
            if (hidden.has(full)) {
                revealEverywhere(full);
                return;
            }
            return base.apply(this, arguments);
        };
        wrapped.__nxImageGuard = true;
        window.openImageLightbox = wrapped;
    }

    function boot() {
        guardLightbox();
        scan(document.body);
        var queued = false;
        var records = [];
        var observer = new MutationObserver(function (batch) {
            for (var i = 0; i < batch.length; i++) records.push(batch[i]);
            if (queued) return;
            queued = true;
            window.requestAnimationFrame(function () {
                queued = false;
                var pending = records;
                records = [];
                for (var r = 0; r < pending.length; r++) {
                    var added = pending[r].addedNodes || [];
                    for (var n = 0; n < added.length; n++) scan(added[n]);
                }
            });
        });
        observer.observe(document.body, { childList: true, subtree: true });
    }

    // chat.js loads before this file, so the lightbox is ready to guard now.
    guardLightbox();

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.nxImageFilter = {
        inspect: inspect,
        scan: scan,
        isHidden: function (src) { return hidden.has(src); }
    };
})();
