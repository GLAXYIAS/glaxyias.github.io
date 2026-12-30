(function () {
  'use strict';
  if (window.__nxMobileMenu) return;
  window.__nxMobileMenu = true;

  var style = document.createElement('style');
  style.id = 'nx-mobile-menu-style';
  style.textContent =
    '#nx-mobile-menu-btn{position:fixed;right:14px;bottom:76px;z-index:49998;display:none;align-items:center;gap:8px;min-height:44px;padding:0 15px;border-radius:999px;border:1px solid rgba(255,138,0,.55);background:rgba(14,10,6,.94);color:#ffb25e;font:700 13px/1 system-ui,sans-serif;box-shadow:0 8px 22px rgba(0,0,0,.45);cursor:pointer}' +
    '#nx-mobile-menu-btn.nx-open{background:#ff8a00;color:#160b00}' +
    '#nx-mobile-menu{position:fixed;right:14px;bottom:130px;z-index:49999;display:none;min-width:190px;padding:8px;border-radius:14px;border:1px solid rgba(255,138,0,.45);background:rgba(12,9,6,.98);box-shadow:0 14px 34px rgba(0,0,0,.55);font-family:system-ui,sans-serif}' +
    '#nx-mobile-menu.nx-open{display:block}' +
    '#nx-mobile-menu button{display:flex;width:100%;align-items:center;gap:10px;padding:11px 12px;border:0;border-radius:9px;background:transparent;color:#ffd7a8;font:600 14px/1.2 system-ui,sans-serif;text-align:left;cursor:pointer}' +
    '#nx-mobile-menu button:hover,#nx-mobile-menu button:focus{background:rgba(255,138,0,.14);outline:none}' +
    '#nx-mobile-menu .nx-mm-sep{height:1px;margin:6px 4px;background:rgba(255,138,0,.16)}' +
    '@media(max-width:700px){#nx-mobile-menu-btn{display:inline-flex}}';
  document.head.appendChild(style);

  var btn = document.createElement('button');
  btn.id = 'nx-mobile-menu-btn';
  btn.type = 'button';
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', 'nx-mobile-menu');
  btn.innerHTML = '<i class="fas fa-bars" aria-hidden="true"></i><span>Menu</span>';
  document.body.appendChild(btn);

  var panel = document.createElement('div');
  panel.id = 'nx-mobile-menu';
  panel.setAttribute('role', 'menu');
  panel.innerHTML =
    '<button type="button" role="menuitem" data-nx-mm="profile"><i class="fas fa-user" aria-hidden="true"></i><span>Profile</span></button>' +
    '<button type="button" role="menuitem" data-nx-mm="settings"><i class="fas fa-gear" aria-hidden="true"></i><span>Settings</span></button>' +
    '<div class="nx-mm-sep" role="separator"></div>' +
    '<button type="button" role="menuitem" data-nx-mm="home"><i class="fas fa-house" aria-hidden="true"></i><span>Home</span></button>';
  document.body.appendChild(panel);

  function closeMenu() {
    panel.classList.remove('nx-open');
    btn.classList.remove('nx-open');
    btn.setAttribute('aria-expanded', 'false');
  }

  function openMenu() {
    panel.classList.add('nx-open');
    btn.classList.add('nx-open');
    btn.setAttribute('aria-expanded', 'true');
  }

  btn.addEventListener('click', function (e) {
    e.stopPropagation();
    if (panel.classList.contains('nx-open')) closeMenu(); else openMenu();
  });

  panel.addEventListener('click', function (e) {
    var item = e.target && e.target.closest ? e.target.closest('[data-nx-mm]') : null;
    if (!item) return;
    var what = item.getAttribute('data-nx-mm');
    closeMenu();
    if (what === 'profile') {
      if (typeof window.openProfileModal === 'function') window.openProfileModal();
      else {
        var p = document.getElementById('nav-profile');
        if (p) p.click();
      }
    } else if (what === 'settings') {
      var s = document.getElementById('settingsBtn');
      if (s) s.click(); else window.location.href = '/preferences/preferences.html';
    } else if (what === 'home') {
      var h = document.getElementById('nav-home');
      if (h) h.click(); else window.location.href = '/h/main.html';
    }
  });

  document.addEventListener('click', function (e) {
    if (!panel.contains(e.target) && e.target !== btn && !btn.contains(e.target)) closeMenu();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeMenu();
  });
})();
