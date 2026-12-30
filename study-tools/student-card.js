/**
 * Profile card controller for the home-page Profile panel.
 *
 * The card markup already lives in index.html (#profileSection). This script
 * moves it into the modal, removes the old iframe element, and fills it from the
 * same Cloudflare endpoint the profile page uses. No nested document is created.
 */
(function () {
  'use strict';

  var WORKER = 'https://apithingy.jlsniperelite4.workers.dev';
  var DEFAULT_PFP = '/pictures/student-avatar.png';
  var RECOVERY_SALT = 'nullx-recovery-v1';
  var QUESTIONS = [
    'What was the name of your first pet?',
    'What city were you born in?',
    'What was the name of your first school?',
    'What is your favorite food?',
    'What was your childhood nickname?'
  ];

  var modal = document.getElementById('profile-modal');
  var shell = modal && modal.querySelector('.profile-modal-shell');
  var section = document.getElementById('profileSection');
  if (!modal || !shell || !section) return;

  var frame = document.getElementById('profile-modal-frame');
  if (frame && frame.parentNode) frame.parentNode.removeChild(frame);

  var body = document.createElement('div');
  body.id = 'profile-modal-body';
  body.style.cssText =
    'flex:1 1 auto;min-height:0;overflow-y:auto;padding:28px 16px 48px;' +
    'display:flex;justify-content:center;align-items:flex-start;background:#0a0a0c;';
  body.appendChild(section);
  shell.appendChild(body);

  var avatar = document.getElementById('pfp-preview');
  var nameEl = document.getElementById('display-username');
  var bioEl = document.getElementById('bio-input');
  var joinedEl = document.getElementById('join-date');
  var infoUser = document.getElementById('info-username');
  var fileEl = document.getElementById('pfp-file-input');
  var saveBtn = document.getElementById('save-profile-btn');
  var statusEl = document.getElementById('save-status');
  var details = section.querySelector('.profile-details-section');
  var upload = section.querySelector('.avatar-upload-section');
  var noteEl = null;

  var roleId = null;
  var currentPfp = '';
  var pendingPfp = '';
  var loadedFor = '';

  var recoveryCard = null;
  var recoveryStatus = null;
  var recoverySelects = [];
  var recoveryInputs = [];
  var recoverySaveBtn = null;
  var recoveryLoadedFor = '';

  function user() {
    try { return localStorage.getItem('chatUser') || ''; } catch (e) { return ''; }
  }

  function authToken() {
    try { return localStorage.getItem('nx_token') || localStorage.getItem('nxChatToken') || ''; } catch (e) { return ''; }
  }

  function setStatus(text, color) {
    if (!statusEl) return;
    statusEl.textContent = text || '';
    statusEl.style.color = color || '#c4b5fd';
  }

  function initialsAvatar(name) {
    var raw = (name || '?').trim() || '?';
    var parts = raw.split(/[\s._-]+/).filter(Boolean);
    var initials = parts.length >= 2 ? parts[0][0] + parts[1][0] : raw.slice(0, 2);
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="#4c1d95"/><stop offset="55%" stop-color="#7c3aed"/>' +
      '<stop offset="100%" stop-color="#db2777"/></linearGradient></defs>' +
      '<rect width="128" height="128" fill="url(#g)"/>' +
      '<text x="64" y="72" text-anchor="middle" font-family="system-ui,sans-serif" font-size="48" font-weight="700" fill="#f5f3ff">' +
      initials.toUpperCase() + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function paintAvatar(url, name) {
    if (!avatar) return;
    var safe = (url == null ? '' : String(url)).trim();
    if (!safe || safe === 'null' || safe === 'undefined' || safe === 'N/A') {
      avatar.src = DEFAULT_PFP;
      return;
    }
    avatar.onerror = function () {
      avatar.onerror = null;
      avatar.src = initialsAvatar(name);
    };
    avatar.src = safe;
  }

  function removeMemberBadge() {
    var old = document.getElementById('nx-member-badge');
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  /* Adds the NULL_PRO or NULL_PREMIUM badge beside the profile name. */
  function paintMemberBadge(name) {
    removeMemberBadge();
    var members = window.NXMembers;
    if (!name || !members || !members.API) return;
    fetch(members.API + '/membership?username=' + encodeURIComponent(name), { cache: 'no-store' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (info) {
        if (!info || !info.badge || loadedFor !== name) return;
        var badge = members.makeBadge(info);
        if (!badge) return;
        badge.id = 'nx-member-badge';
        var target = nameEl || infoUser;
        if (target && target.parentNode) target.parentNode.insertBefore(badge, target.nextSibling);
      }).catch(function () { /* ignore */ });
  }

  function renderGuest() {
    removeMemberBadge();
    if (upload) upload.style.display = 'none';
    if (details) details.style.display = 'none';
    if (recoveryCard) recoveryCard.style.display = 'none';
    paintAvatar('', 'Guest');
    if (nameEl) nameEl.textContent = 'Guest';
    if (infoUser) infoUser.textContent = 'Guest';
    if (joinedEl) joinedEl.textContent = '\u2014';
    setStatus('');
    if (noteEl) return;
    noteEl = document.createElement('p');
    noteEl.id = 'profile-guest-note';
    noteEl.style.cssText = 'color:#a5a0b5;font-size:13px;line-height:1.6;margin:0;';
    noteEl.innerHTML = 'You are not signed in yet. ' +
      '<a href="/portal/sign-in.html" style="color:#b98cff;font-weight:600;">Sign in</a> to set your avatar and bio, ' +
      'or <a href="/student-profile/profile.html" style="color:#b98cff;font-weight:600;">open the full profile page</a>.';
    var card = section.querySelector('.profile-card');
    if (card) card.appendChild(noteEl);
  }

  function renderUser(name) {
    if (upload) upload.style.display = '';
    if (details) details.style.display = '';
    if (recoveryCard) recoveryCard.style.display = '';
    if (noteEl && noteEl.parentNode) { noteEl.parentNode.removeChild(noteEl); noteEl = null; }
    if (nameEl) nameEl.textContent = name;
    if (infoUser) infoUser.textContent = name;
    paintAvatar('', name);
  }

  function sha256Hex(text) {
    if (!(window.crypto && window.crypto.subtle)) {
      return Promise.reject(new Error('This browser cannot save recovery answers securely.'));
    }
    return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
      .then(function (buffer) {
        var bytes = new Uint8Array(buffer);
        var out = '';
        for (var i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
        return out;
      });
  }

  function normalizeAnswer(value) {
    return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function answerHash(name, answer) {
    return sha256Hex(normalizeAnswer(answer) + '|' + String(name || '').toLowerCase() + '|' + RECOVERY_SALT);
  }

  function ensureRecoveryCard() {
    if (recoveryCard) return;
    var card = section.querySelector('.profile-card');
    if (!card) return;

    recoveryCard = document.createElement('div');
    recoveryCard.id = 'profile-recovery-card';
    recoveryCard.style.cssText = 'margin-top:24px;padding-top:22px;border-top:1px solid rgba(255,255,255,0.12);';

    var heading = document.createElement('h3');
    heading.textContent = 'Password recovery';
    heading.style.cssText = 'margin:0 0 6px;color:#fff;font-size:1.05rem;';
    var copy = document.createElement('p');
    copy.textContent = 'Pick three questions only you can answer. If you forget your password, the sign-in page will ask these questions so you can set a new one.';
    copy.style.cssText = 'margin:0 0 14px;color:#a5a0b5;font-size:13px;line-height:1.55;';

    var rows = document.createElement('div');
    rows.style.cssText = 'display:flex;flex-direction:column;gap:12px;';
    for (var i = 0; i < 3; i++) {
      var row = document.createElement('div');
      row.style.cssText = 'display:flex;flex-direction:column;gap:6px;';
      var label = document.createElement('label');
      label.textContent = 'Question ' + (i + 1);
      label.style.cssText = 'color:#ffb25e;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;';
      var select = document.createElement('select');
      select.style.cssText = 'width:100%;padding:9px 10px;border-radius:6px;border:1px solid rgba(255,138,0,.35);background:#111;color:#fff;font:inherit;font-size:13px;';
      QUESTIONS.forEach(function (question) {
        var option = document.createElement('option');
        option.value = question;
        option.textContent = question;
        select.appendChild(option);
      });
      select.value = QUESTIONS[i];
      var input = document.createElement('input');
      input.type = 'text';
      input.autocomplete = 'off';
      input.placeholder = 'Your answer';
      input.maxLength = 120;
      input.style.cssText = 'width:100%;padding:9px 10px;border-radius:6px;border:1px solid rgba(255,138,0,.25);background:#111;color:#fff;font:inherit;font-size:13px;box-sizing:border-box;';
      row.appendChild(label);
      row.appendChild(select);
      row.appendChild(input);
      rows.appendChild(row);
      recoverySelects.push(select);
      recoveryInputs.push(input);
    }

    recoverySaveBtn = document.createElement('button');
    recoverySaveBtn.type = 'button';
    recoverySaveBtn.textContent = 'Save recovery questions';
    recoverySaveBtn.style.cssText = 'margin-top:14px;padding:10px 16px;border:0;border-radius:6px;background:#ff8a00;color:#0a0a0a;font:inherit;font-weight:700;cursor:pointer;';
    recoveryStatus = document.createElement('p');
    recoveryStatus.style.cssText = 'margin:10px 0 0;font-size:12px;line-height:1.5;color:#a5a0b5;';
    recoveryStatus.textContent = '';

    recoveryCard.appendChild(heading);
    recoveryCard.appendChild(copy);
    recoveryCard.appendChild(rows);
    recoveryCard.appendChild(recoverySaveBtn);
    recoveryCard.appendChild(recoveryStatus);
    card.appendChild(recoveryCard);

    recoverySaveBtn.addEventListener('click', saveRecovery);
  }

  function loadRecovery(name) {
    ensureRecoveryCard();
    if (!recoveryCard || !name) return;
    if (recoveryLoadedFor === name) return;
    recoveryLoadedFor = name;
    recoveryStatus.textContent = 'Loading your saved questions\u2026';

    fetch(WORKER + '/security-questions?username=' + encodeURIComponent(name), {
      headers: { 'Content-Type': 'application/json' }
    }).then(function (res) {
      return res.ok ? res.json() : null;
    }).then(function (data) {
      var questions = data && Array.isArray(data.questions) ? data.questions.slice(0, 3) : [];
      if (!questions.length) {
        recoveryStatus.textContent = 'No questions saved yet. Pick three and save.';
        return;
      }
      questions.forEach(function (question, index) {
        var select = recoverySelects[index];
        if (!select) return;
        var found = false;
        for (var i = 0; i < select.options.length; i++) {
          if (select.options[i].value === question) { found = true; break; }
        }
        if (!found) {
          var option = document.createElement('option');
          option.value = question;
          option.textContent = question;
          select.appendChild(option);
        }
        select.value = question;
        recoveryInputs[index].placeholder = 'New answer (leave blank to keep)';
      });
      recoveryStatus.textContent = 'Questions saved. Enter all three answers to change them.';
    }).catch(function () {
      recoveryStatus.textContent = 'Could not load your recovery questions right now.';
    });
  }

  function saveRecovery() {
    var name = user();
    if (!name) return;
    if (!authToken()) {
      recoveryStatus.textContent = 'Sign in again first.';
      return;
    }
    var answers = recoveryInputs.map(function (input) { return input.value.trim(); });
    if (answers.some(function (answer) { return !answer; })) {
      recoveryStatus.textContent = 'Answer all three questions.';
      return;
    }
    var questions = recoverySelects.map(function (select) { return select.value; });
    var btn = recoverySaveBtn;
    if (btn) btn.disabled = true;
    recoveryStatus.textContent = 'Saving\u2026';

    Promise.all(answers.map(function (answer) { return answerHash(name, answer); })).then(function (hashes) {
      return fetch(WORKER + '/security-questions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + authToken()
        },
        body: JSON.stringify({
          username: name,
          questions: questions.map(function (question, index) {
            return { question: question, answerHash: hashes[index] };
          })
        })
      });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data && (data.message || data.error) || 'Could not save.');
        recoveryStatus.textContent = 'Recovery questions saved.';
        recoveryInputs.forEach(function (input) { input.value = ''; input.placeholder = 'New answer (leave blank to keep)'; });
      });
    }).catch(function (err) {
      recoveryStatus.textContent = (err && err.message) || 'Could not save your questions.';
    }).then(function () {
      if (btn) btn.disabled = false;
    });
  }

  function ensureRoleId(name) {
    if (roleId) return Promise.resolve(roleId);
    return fetch(WORKER + '/user-roles?username=' + encodeURIComponent(name), {
      headers: { 'Content-Type': 'application/json' }
    }).then(function (res) {
      return res.ok ? res.json() : null;
    }).then(function (row) {
      if (!row || row.id == null) throw new Error('No profile row');
      roleId = row.id;
      return roleId;
    });
  }

  function savePfp(url) {
    var name = user();
    if (!name) return;
    setStatus('Saving picture\u2026', '#c4b5fd');
    ensureRoleId(name).then(function (id) {
      return fetch(WORKER + '/user-roles', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: id, pfp_url: url })
      });
    }).then(function (res) {
      if (!res.ok) throw new Error('Save refused');
      currentPfp = url;
      pendingPfp = '';
      setStatus('Profile picture saved', '#4ade80');
      setTimeout(function () { setStatus(''); }, 2800);
    }).catch(function () {
      setStatus('Picture set, but it could not be saved. Press Save Changes to retry.', '#ff4a4a');
    });
  }

  function openCropper(src) {
    var overlay = document.createElement('div');
    overlay.id = 'pfp-crop-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483550;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;background:rgba(4,4,6,0.92);';
    overlay.innerHTML =
      '<div role="dialog" aria-modal="true" aria-label="Move your profile picture" style="width:min(420px,100%);max-height:calc(100vh - 32px);overflow:auto;background:#0f0f12;border:1px solid rgba(255,138,0,0.5);border-radius:14px;padding:20px;box-sizing:border-box;color:#fff;box-shadow:0 20px 60px rgba(0,0,0,0.6);">' +
        '<h3 style="margin:0 0 6px;font-size:1.15rem;">Move your picture</h3>' +
        '<p style="margin:0 0 16px;color:#b6adbf;font-size:13px;line-height:1.5;">Drag the picture inside the circle and use the slider to zoom. What you see here is exactly how it will look.</p>' +
        '<div style="display:flex;justify-content:center;">' +
          '<div data-stage style="width:min(74vw,300px);aspect-ratio:1;border-radius:50%;overflow:hidden;position:relative;touch-action:none;cursor:grab;background:#111;box-shadow:0 0 0 1px rgba(255,138,0,0.55),0 0 0 9999px rgba(0,0,0,0.35);">' +
            '<img data-photo alt="" draggable="false" style="position:absolute;left:50%;top:50%;max-width:none;max-height:none;transform-origin:center;user-select:none;pointer-events:none;will-change:transform;">' +
          '</div>' +
        '</div>' +
        '<label style="display:flex;align-items:center;gap:10px;margin:18px 0 6px;color:#ffb25e;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;">Zoom' +
          '<input data-zoom type="range" min="1" max="3" step="0.01" value="1" style="flex:1;accent-color:#ff8a00;">' +
        '</label>' +
        '<p data-msg style="min-height:18px;margin:6px 0 12px;color:#ff7b7b;font-size:12px;line-height:1.4;"></p>' +
        '<div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">' +
          '<button data-cancel type="button" style="padding:10px 16px;border-radius:8px;border:1px solid rgba(255,255,255,0.18);background:transparent;color:#ddd;font:inherit;cursor:pointer;">Cancel</button>' +
          '<button data-use type="button" style="padding:10px 16px;border-radius:8px;border:0;background:#ff8a00;color:#0a0a0a;font:inherit;font-weight:700;cursor:pointer;">Use this picture</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(overlay);
    var stage = overlay.querySelector('[data-stage]');
    var photo = overlay.querySelector('[data-photo]');
    var zoom = overlay.querySelector('[data-zoom]');
    var useBtn = overlay.querySelector('[data-use]');
    var cancelBtn = overlay.querySelector('[data-cancel]');
    var msg = overlay.querySelector('[data-msg]');
    var stageSize = Math.max(1, stage.clientWidth || 300);
    var scale = 1;
    var offsetX = 0;
    var offsetY = 0;
    var baseW = 0;
    var baseH = 0;
    var drag = null;
    var img = new Image();

    function close() {
      document.removeEventListener('keydown', onKey);
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    }

    function onKey(event) {
      if (event.key === 'Escape') close();
    }

    function dimensions() {
      var fit = Math.max(stageSize / baseW, stageSize / baseH) * scale;
      return { w: baseW * fit, h: baseH * fit };
    }

    function clamp() {
      if (!baseW || !baseH) return;
      var size = dimensions();
      var maxX = Math.max(0, (size.w - stageSize) / 2);
      var maxY = Math.max(0, (size.h - stageSize) / 2);
      offsetX = Math.max(-maxX, Math.min(maxX, offsetX));
      offsetY = Math.max(-maxY, Math.min(maxY, offsetY));
    }

    function draw() {
      if (!baseW || !baseH) return;
      var size = dimensions();
      photo.style.width = size.w + 'px';
      photo.style.height = size.h + 'px';
      photo.style.transform = 'translate(-50%,-50%) translate(' + offsetX + 'px,' + offsetY + 'px)';
    }

    function endDrag() {
      drag = null;
      stage.style.cursor = 'grab';
    }

    stage.addEventListener('pointerdown', function (event) {
      if (!baseW) return;
      event.preventDefault();
      drag = { x: event.clientX, y: event.clientY, ox: offsetX, oy: offsetY };
      stage.style.cursor = 'grabbing';
      try { stage.setPointerCapture(event.pointerId); } catch (e) {}
    });
    stage.addEventListener('pointermove', function (event) {
      if (!drag) return;
      offsetX = drag.ox + (event.clientX - drag.x);
      offsetY = drag.oy + (event.clientY - drag.y);
      clamp();
      draw();
    });
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener('wheel', function (event) {
      event.preventDefault();
      var next = scale * (event.deltaY < 0 ? 1.1 : 0.9);
      scale = Math.max(1, Math.min(3, next));
      zoom.value = String(scale);
      clamp();
      draw();
    }, { passive: false });
    zoom.addEventListener('input', function () {
      scale = Math.max(1, Math.min(3, parseFloat(zoom.value) || 1));
      clamp();
      draw();
    });

    img.onload = function () {
      baseW = img.naturalWidth;
      baseH = img.naturalHeight;
      if (!baseW || !baseH) {
        msg.textContent = 'That picture could not be read.';
        return;
      }
      photo.src = img.src;
      clamp();
      draw();
    };
    img.onerror = function () {
      msg.textContent = 'That picture could not be read.';
    };
    img.src = src;

    cancelBtn.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    useBtn.addEventListener('click', function () {
      if (!baseW || !baseH) {
        msg.textContent = 'The picture is still loading. Try again in a second.';
        return;
      }
      var canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, 512, 512);
      var size = dimensions();
      var k = 512 / stageSize;
      ctx.drawImage(img, 256 + (offsetX - size.w / 2) * k, 256 + (offsetY - size.h / 2) * k, size.w * k, size.h * k);
      var out = canvas.toDataURL('image/jpeg', 0.85);
      if (out.length > 900000) out = canvas.toDataURL('image/jpeg', 0.55);
      pendingPfp = out;
      paintAvatar(out, nameEl ? nameEl.textContent : '');
      close();
      savePfp(out);
    });

    setTimeout(function () { try { useBtn.focus(); } catch (e) {} }, 30);
  }

  function readImage(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = reject;
      reader.onload = function () { resolve(reader.result); };
      reader.readAsDataURL(file);
    });
  }

  function loadProfile(name) {
    if (loadedFor === name) return;
    loadedFor = name;
    paintMemberBadge(name);
    setStatus('Loading\u2026', '#c4b5fd');

    fetch(WORKER + '/user-roles?username=' + encodeURIComponent(name), {
      headers: { 'Content-Type': 'application/json' }
    }).then(function (res) {
      return res.ok ? res.json() : null;
    }).then(function (role) {
      if (!role || !role.username) return;
      roleId = role.id == null ? null : role.id;
      currentPfp = role.pfp_url || '';
      paintAvatar(currentPfp, name);
      if (bioEl) bioEl.value = (role.bio || '').slice(0, 250);
      setStatus('');
    }).catch(function () {
      setStatus('Could not load profile details.', '#ff4a4a');
    });

    fetch(WORKER + '/users?username=' + encodeURIComponent(name), {
      headers: { 'Content-Type': 'application/json' }
    }).then(function (res) {
      return res.ok ? res.json() : null;
    }).then(function (data) {
      if (!data || !data.created_at || !joinedEl) return;
      var when = new Date(data.created_at);
      if (!isNaN(when.getTime())) {
        joinedEl.textContent = when.toLocaleDateString(undefined, {
          year: 'numeric', month: 'long', day: 'numeric'
        });
      }
    }).catch(function () {});
  }

  function load() {
    section.style.setProperty('display', 'block', 'important');
    ensureRecoveryCard();
    var name = user();
    if (!name) {
      loadedFor = '';
      recoveryLoadedFor = '';
      renderGuest();
      return;
    }
    renderUser(name);
    loadProfile(name);
    loadRecovery(name);
  }

  if (fileEl) {
    fileEl.addEventListener('change', function () {
      var file = fileEl.files && fileEl.files[0];
      if (!file) return;
      if (!file.type || file.type.indexOf('image/') !== 0) {
        setStatus('Please choose an image file.', '#ff4a4a');
        fileEl.value = '';
        return;
      }
      if (file.size > 4 * 1024 * 1024) {
        setStatus('That image is too large (max 4MB).', '#ff4a4a');
        fileEl.value = '';
        return;
      }
      setStatus('Opening picture\u2026', '#c4b5fd');
      readImage(file).then(function (dataUrl) {
        setStatus('');
        openCropper(dataUrl);
      }).catch(function () {
        setStatus('Could not read that image.', '#ff4a4a');
      }).then(function () {
        fileEl.value = '';
      });
    });
  }

  if (saveBtn) {
    saveBtn.addEventListener('click', function () {
      var name = user();
      if (!name) return;

      var bio = bioEl ? bioEl.value.trim() : '';
      var finalPfp = pendingPfp || currentPfp || DEFAULT_PFP;
      saveBtn.disabled = true;
      setStatus('Saving\u2026', '#c4b5fd');

      ensureRoleId(name).then(function (id) {
        return fetch(WORKER + '/user-roles', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: id, bio: bio, pfp_url: finalPfp })
        });
      }).then(function (res) {
        if (!res.ok) throw new Error('Save refused');
        currentPfp = finalPfp;
        pendingPfp = '';
        setStatus('Profile updated', '#4ade80');
        setTimeout(function () { setStatus(''); }, 2800);
      }).catch(function () {
        setStatus('Could not save. Try a smaller image.', '#ff4a4a');
      }).then(function () {
        saveBtn.disabled = false;
      });
    });
  }

  window.nxProfilePanel = { load: load };
})();
