/*
 * Runtime shim for the single-file offline copy of the Null X home page.
 *
 * scripts/build-offline.mjs reads this file, replaces the three NX_OFFLINE_*
 * placeholder tokens below (embedded files, full-site URL, placeholder
 * picture), syntax-checks the result, and inlines it at the top of the
 * offline <head>. It runs before any page script.
 *
 * What it does:
 *   - serves later-loaded helper scripts and small JSON files from embedded
 *     base64 copies and refuses every other network request,
 *   - points <img>, innerHTML pictures, and inline background pictures at
 *     embedded pictures or the neutral cover,
 *   - turns the duplicate stylesheet link the page adds into an empty data URL,
 *   - blocks service-worker registration and unregisters old root workers,
 *   - shows a short note for links and sidebar buttons that lead to pages
 *     which are not part of the one-file copy.
 */
(function () {
  'use strict';
  var FILES = __NX_OFFLINE_FILES__;
  var FULL_SITE = __NX_OFFLINE_FULL_SITE__;
  var PLACEHOLDER = __NX_OFFLINE_PLACEHOLDER__;
  var cache = {};

  function decode(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }

  function isImageKey(key) {
    return /\.(?:svg|png|jpe?g|gif|webp|ico|avif|bmp)$/i.test(key);
  }

  function mimeFor(key) {
    if (/\.json$/i.test(key)) return 'application/json;charset=utf-8';
    if (/\.html$/i.test(key)) return 'text/html;charset=utf-8';
    if (/\.css$/i.test(key)) return 'text/css;charset=utf-8';
    if (/\.svg$/i.test(key)) return 'image/svg+xml';
    if (/\.png$/i.test(key)) return 'image/png';
    if (/\.jpe?g$/i.test(key)) return 'image/jpeg';
    if (/\.gif$/i.test(key)) return 'image/gif';
    if (/\.webp$/i.test(key)) return 'image/webp';
    if (/\.ico$/i.test(key)) return 'image/x-icon';
    return 'text/javascript;charset=utf-8';
  }

  function pathOf(url) {
    var p;
    try { p = new URL(String(url), location.href).pathname; } catch (e) { p = String(url); }
    try { p = decodeURIComponent(p); } catch (e) {}
    return p.replace(/\\/g, '/').split('?')[0].split('#')[0];
  }

  function keyFor(url, kind) {
    var p = pathOf(url);
    var keys = Object.keys(FILES);
    var i, k;
    function allowed(key) {
      if (kind === 'image') return isImageKey(key);
      if (kind === 'data') return !isImageKey(key);
      return true;
    }
    for (i = 0; i < keys.length; i += 1) {
      k = keys[i];
      if (!allowed(k)) continue;
      if (p === k || p === '/' + k || (p.length > k.length + 1 && p.slice(-(k.length + 1)) === '/' + k)) return k;
    }
    /* Inline scripts have no .src, so some loaders resolve a bare file name
       (for example "JS/tab-launcher.js"). Match those by file name. */
    var base = p.split('/').pop();
    for (i = 0; i < keys.length; i += 1) {
      k = keys[i];
      if (allowed(k) && k.split('/').pop() === base) return k;
    }
    return null;
  }

  function dataUrl(key) {
    if (!cache[key]) cache[key] = 'data:' + mimeFor(key) + ';base64,' + FILES[key];
    return cache[key];
  }

  function lookup(url) {
    var key = keyFor(url, 'data');
    return key ? { key: key, bytes: decode(FILES[key]) } : null;
  }

  /* Pictures: embedded ones become data URLs; anything that is not in the
     offline file becomes the neutral cover instead of a broken image. */
  function assetUrl(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return s;
    if (/^(?:data:|blob:|about:)/i.test(s)) return s;
    var key = /^[a-z][a-z0-9+.-]*:/i.test(s) || s.indexOf('//') === 0 ? null : keyFor(s, 'image');
    return key ? dataUrl(key) : PLACEHOLDER;
  }

  function rewriteHtml(html) {
    if (typeof html !== 'string' || html.indexOf('src') === -1) return html;
    try {
      return html.replace(/(<img\b[^>]*?\bsrc\s*=\s*)(["'])(.*?)\2/gi, function (all, pre, quote, value) {
        return pre + quote + assetUrl(value) + quote;
      });
    } catch (e) { return html; }
  }

  function rewriteCssUrls(text) {
    if (text.indexOf('url(') === -1) return text;
    try {
      return text.replace(/url\(\s*(["']?)(.*?)\1\s*\)/gi, function (all, quote, value) {
        return 'url("' + assetUrl(value) + '")';
      });
    } catch (e) { return text; }
  }

  /* Later-loaded helper scripts come from the embedded copies; anything else
     is replaced with an empty script so the browser never opens a connection. */
  try {
    var desc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');
    if (desc && desc.set) {
      Object.defineProperty(HTMLScriptElement.prototype, 'src', {
        configurable: true,
        enumerable: desc.enumerable,
        get: desc.get,
        set: function (value) {
          var key = keyFor(value, 'data');
          desc.set.call(this, key ? dataUrl(key) : 'data:text/javascript,');
        }
      });
    }
  } catch (e) {}

  /* The page shows pictures through <img> tags built in HTML strings and set
     with img.src, and it adds one duplicate stylesheet link. Rewrite the
     pictures to the embedded copies (or the neutral cover) and turn the
     stylesheet link into an empty inline style so nothing leaves the file. */
  try {
    var imgDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (imgDesc && imgDesc.set) {
      Object.defineProperty(HTMLImageElement.prototype, 'src', {
        configurable: true,
        enumerable: imgDesc.enumerable,
        get: imgDesc.get,
        set: function (value) { imgDesc.set.call(this, assetUrl(value)); }
      });
    }
    var htmlDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    if (htmlDesc && htmlDesc.set) {
      Object.defineProperty(Element.prototype, 'innerHTML', {
        configurable: true,
        enumerable: htmlDesc.enumerable,
        get: htmlDesc.get,
        set: function (value) { htmlDesc.set.call(this, rewriteHtml(String(value))); }
      });
    }
    var origInsert = Element.prototype.insertAdjacentHTML;
    if (origInsert) {
      Element.prototype.insertAdjacentHTML = function (position, html) {
        return origInsert.call(this, position, rewriteHtml(String(html)));
      };
    }
    var origSetAttr = Element.prototype.setAttribute;
    if (origSetAttr) {
      Element.prototype.setAttribute = function (name, value) {
        var n = String(name).toLowerCase();
        if (n === 'src' && this.tagName === 'IMG') value = assetUrl(value);
        else if (n === 'href' && this.tagName === 'LINK' && /stylesheet/i.test(this.rel || '')) value = 'data:text/css,';
        return origSetAttr.call(this, name, value);
      };
    }
    var linkDesc = Object.getOwnPropertyDescriptor(HTMLLinkElement.prototype, 'href');
    if (linkDesc && linkDesc.set) {
      Object.defineProperty(HTMLLinkElement.prototype, 'href', {
        configurable: true,
        enumerable: linkDesc.enumerable,
        get: linkDesc.get,
        set: function (value) {
          linkDesc.set.call(this, /stylesheet/i.test(this.rel || '') ? 'data:text/css,' : value);
        }
      });
    }
  } catch (e) {}

  /* Inline background pictures (spotlight and daily item artwork) take the
     same embedded/placeholder paths as <img> tags. Scripts set them through
     element.style, which changes the style attribute, so a watcher rewrites
     that attribute before the browser starts loading the picture. */
  try {
    var origSetProp = CSSStyleDeclaration.prototype.setProperty;
    if (origSetProp) {
      CSSStyleDeclaration.prototype.setProperty = function (name, value, priority) {
        if (/^background(?:-image)?$/i.test(String(name))) value = rewriteCssUrls(String(value));
        return origSetProp.call(this, name, value, priority);
      };
    }
    var origStyleSetAttr = Element.prototype.setAttribute;
    var fixStyleAttr = function (el) {
      try {
        if (!el || !el.getAttribute) return;
        var st = el.getAttribute('style');
        if (st && st.indexOf('url(') !== -1) {
          var next = rewriteCssUrls(st);
          if (next !== st && origStyleSetAttr) origStyleSetAttr.call(el, 'style', next);
        }
      } catch (e) {}
    };
    var mo = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i += 1) {
        var m = mutations[i];
        if (m.type === 'attributes') {
          fixStyleAttr(m.target);
        } else if (m.addedNodes) {
          for (var j = 0; j < m.addedNodes.length; j += 1) {
            var n = m.addedNodes[j];
            if (!n || n.nodeType !== 1) continue;
            if (n.hasAttribute && n.hasAttribute('style')) fixStyleAttr(n);
            if (n.querySelectorAll) {
              var styled = n.querySelectorAll('[style*="url("]');
              for (var k = 0; k < styled.length; k += 1) fixStyleAttr(styled[k]);
            }
          }
        }
      }
    });
    mo.observe(document.documentElement || document, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });
  } catch (e) {}

  /* Service workers need a server and network files; this copy has neither.
     Block new registrations and retire old workers from earlier versions of
     the site (but keep the main site's own /study-helper.js worker). */
  try {
    if (navigator.serviceWorker) {
      if (typeof navigator.serviceWorker.register === 'function') {
        navigator.serviceWorker.register = function () {
          return Promise.reject(new Error('Offline copy: service workers are off.'));
        };
      }
      if (typeof navigator.serviceWorker.getRegistrations === 'function') {
        navigator.serviceWorker.getRegistrations().then(function (regs) {
          for (var i = 0; i < regs.length; i += 1) {
            var r = regs[i];
            var worker = r.active || r.waiting || r.installing;
            var url = worker && worker.scriptURL ? worker.scriptURL : '';
            if (!/\/study-helper\.js(?:$|[?#])/.test(url)) { try { r.unregister(); } catch (e) {} }
          }
        }).catch(function () {});
      }
    }
  } catch (e) {}

  /* The page asks for small JSON files (study plans, version). Answer them from
     the embedded copies; refuse every other request. */
  try {
    window.fetch = function (input) {
      var url = typeof input === 'string' ? input : (input && input.url) || String(input);
      var hit = lookup(url);
      if (hit) {
        return Promise.resolve(new Response(hit.bytes, { status: 200, headers: { 'Content-Type': mimeFor(hit.key) } }));
      }
      return Promise.reject(new TypeError('Offline copy: network access is off.'));
    };
  } catch (e) {}

  var toast = null;
  var toastTimer = null;
  function showToast() {
    try {
      if (!toast) {
        toast = document.createElement('div');
        toast.id = 'nx-offline-toast';
        toast.setAttribute('role', 'status');
        toast.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147483647;max-width:min(92vw,560px);padding:14px 18px;border-radius:12px;border:1px solid rgba(255,138,0,.5);background:#120c06;color:#ffd7a8;font:600 14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;text-align:center;box-shadow:0 14px 40px rgba(0,0,0,.6)';
        document.body.appendChild(toast);
      }
      toast.innerHTML = 'This offline copy has the home page only. Open <a href="' + FULL_SITE + '" target="_blank" rel="noopener" style="color:#ffb35c;text-decoration:underline">' + FULL_SITE.replace(/^https?:\/\//, '') + '</a> for the full site.';
      toast.style.display = 'block';
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { if (toast) toast.style.display = 'none'; }, 6000);
    } catch (e) {}
  }

  /* Links and sidebar buttons that lead to other pages cannot work in a
     one-file copy. Explain that instead of opening a missing file or running
     a page script that needs the network. Real links to other websites still
     open normally. */
  document.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var pageButton = event.target && event.target.closest ? event.target.closest('#nav-extras, #nav-calculator, #nav-communications') : null;
    if (pageButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      showToast();
      return;
    }
    var link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
    var raw = link.getAttribute('href') || '';
    if (!raw || raw.charAt(0) === '#') return;
    var url;
    try { url = new URL(link.href, location.href); } catch (e) { return; }
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== location.origin) return;
    if (url.protocol !== 'file:' && url.protocol !== location.protocol) return;
    event.preventDefault();
    event.stopPropagation();
    showToast();
  }, true);
})();
