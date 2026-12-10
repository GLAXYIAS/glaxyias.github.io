/*
 * Null_X chat: audio/video attachments and the multi-line message box.
 *
 * Images keep using the chat's own attach flow. This add-on handles audio and
 * video files, shows a player in the message list, and makes Enter send while
 * Shift+Enter starts a new line. It is a separate small file so the main chat
 * script does not have to be rewritten.
 */
(function () {
  'use strict';
  if (window.__nxChatMedia) return;
  window.__nxChatMedia = true;

  var API = 'https://apithingy.jlsniperelite4.workers.dev';
  var IMG = '[[IMG]]';
  var AUDIO = '[[AUDIO]]';
  var VIDEO = '[[VIDEO]]';
  var AUDIO_ICON = 'https://fonts.gstatic.com/s/e/notoemoji/latest/1f3b5/emoji.svg';
  var VIDEO_ICON = 'https://fonts.gstatic.com/s/e/notoemoji/latest/1f3ac/emoji.svg';
  var MAX_AUDIO_BYTES = 3 * 1024 * 1024;
  var MAX_VIDEO_BYTES = 30 * 1024 * 1024;
  // Clips this small still ride inside the message itself, the old way.
  var INLINE_MEDIA_BYTES = 3 * 1024 * 1024;
  var staged = { main: null, pm: null };
  var sending = false;

  function escapeAttr(value) {
    return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function mediaParts(content, marker) {
    if (typeof window.nxSplitAttachment === 'function') return window.nxSplitAttachment(content, marker);
    var text = String(content == null ? '' : content);
    if (text.indexOf(marker) !== 0) return { isAttachment: false, src: '', caption: '' };
    var rest = text.slice(marker.length);
    var breakAt = rest.indexOf('\n');
    return {
      isAttachment: true,
      src: breakAt === -1 ? rest : rest.slice(0, breakAt),
      caption: breakAt === -1 ? '' : rest.slice(breakAt + 1)
    };
  }

  /* ------------------------------------------------- audio/video playback */
  function installRenderer() {
    var original = window.nxRenderMessageBody;
    if (typeof original !== 'function') { setTimeout(installRenderer, 150); return; }
    if (original.__nxMedia) return;
    var wrapped = function (content) {
      var text = String(content == null ? '' : content);
      var audio = mediaParts(text, AUDIO);
      if (audio.isAttachment) {
        return '<audio controls preload="metadata" class="nx-media-audio" src="' + escapeAttr(audio.src) + '"></audio>'
          + (audio.caption ? '<div class="chat-attachment-caption">' + original(audio.caption) + '</div>' : '');
      }
      var video = mediaParts(text, VIDEO);
      if (video.isAttachment) {
        return '<video controls preload="metadata" class="nx-media-video" src="' + escapeAttr(video.src) + '"></video>'
          + (video.caption ? '<div class="chat-attachment-caption">' + original(video.caption) + '</div>' : '');
      }
      return original.apply(this, arguments);
    };
    wrapped.__nxMedia = true;
    window.nxRenderMessageBody = wrapped;
  }
  installRenderer();

  /* Keep the lines people type, but not the spaces used to indent the chat's
     own HTML. Without this, every bubble starts with a line of blank space. */
  function addDisplayStyle() {
    if (document.getElementById('nx-chat-display-css')) return;
    var style = document.createElement('style');
    style.id = 'nx-chat-display-css';
    style.textContent = '.message-text-bubble{white-space:pre-line;}'
      + '.nx-media-video{display:block;max-width:100%;max-height:280px;border-radius:8px;background:#000;}'
      + '.nx-media-audio{max-width:100%;}';
    (document.head || document.documentElement).appendChild(style);
  }
  addDisplayStyle();

  function trimBubble(bubble) {
    if (!bubble) return;
    var first = bubble.firstChild;
    while (first && first.nodeType === 3 && !first.nodeValue.trim()) {
      bubble.removeChild(first);
      first = bubble.firstChild;
    }
    if (first && first.nodeType === 3) first.nodeValue = first.nodeValue.replace(/^\s+/, '');
    var last = bubble.lastChild;
    while (last && last.nodeType === 3 && !last.nodeValue.trim()) {
      bubble.removeChild(last);
      last = bubble.lastChild;
    }
    if (last && last.nodeType === 3) last.nodeValue = last.nodeValue.replace(/\s+$/, '');
  }

  function tidyBubbles(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.classList && root.classList.contains('message-text-bubble')) trimBubble(root);
    var found = root.querySelectorAll ? root.querySelectorAll('.message-text-bubble') : [];
    for (var i = 0; i < found.length; i++) trimBubble(found[i]);
  }

  /* ------------------------------------------------------ composer pieces */
  function parts(which) {
    var pm = which === 'pm';
    return {
      input: document.getElementById(pm ? 'pm-message-input' : 'message-input'),
      form: document.getElementById(pm ? 'pm-thread-form' : 'chat-form'),
      fileInput: document.getElementById(pm ? 'pm-attach-image-input' : 'attach-image-input'),
      bar: document.getElementById(pm ? 'pm-image-preview-bar' : 'image-preview-bar'),
      thumb: document.getElementById(pm ? 'pm-image-preview-thumb' : 'image-preview-thumb'),
      cancel: document.getElementById(pm ? 'pm-cancel-image-btn' : 'cancel-image-btn')
    };
  }

  function setPreviewLabel(bar, text) {
    var label = bar && bar.querySelector('span');
    if (label) label.textContent = text;
  }

  function clearStaged(which, hideBar) {
    staged[which] = null;
    var p = parts(which);
    if (p.bar) {
      p.bar.dataset.nxMedia = '';
      if (hideBar) p.bar.classList.add('hidden');
    }
    if (p.thumb && hideBar) p.thumb.removeAttribute('src');
    if (p.fileInput && hideBar) p.fileInput.value = '';
  }

  function sizeLabel(bytes) {
    var mb = Number(bytes || 0) / (1024 * 1024);
    return (mb >= 9.95 ? Math.round(mb) : mb.toFixed(1)) + 'MB';
  }

  function stage(which, file) {
    var type = String((file && file.type) || '');
    if (type.indexOf('image/') === 0) {
      // Images stay with the chat's own attach code. Do not clear the file
      // input here: its change listener still needs the chosen file.
      var imageParts = parts(which);
      clearStaged(which, false);
      if (imageParts.bar) imageParts.bar.classList.add('hidden');
      if (imageParts.thumb) imageParts.thumb.removeAttribute('src');
      setPreviewLabel(imageParts.bar, 'Image attached — press Send');
      return;
    }
    var marker = type.indexOf('audio/') === 0 ? AUDIO : (type.indexOf('video/') === 0 ? VIDEO : '');
    if (!marker) return;

    var p = parts(which);
    var maxBytes = marker === VIDEO ? MAX_VIDEO_BYTES : MAX_AUDIO_BYTES;
    if (file.size > maxBytes) {
      alert(marker === VIDEO
        ? 'Please choose a video smaller than 30MB.'
        : 'Please choose an audio file smaller than 3MB.');
      if (p.fileInput) p.fileInput.value = '';
      return;
    }

    // Remove an image the chat had staged, so only one attachment goes out.
    if (p.cancel) p.cancel.click();

    // A real clip goes to the chat's video storage; the message only carries a
    // short link, so the chat stays quick and the video keeps full quality.
    if (marker === VIDEO && file.size > INLINE_MEDIA_BYTES) {
      staged[which] = { file: file, marker: marker };
      if (p.thumb) p.thumb.src = VIDEO_ICON;
      var formatHint = String(file.type || '').toLowerCase() === 'video/quicktime'
        ? ' (may not play everywhere)' : '';
      setPreviewLabel(p.bar, 'Video attached (' + sizeLabel(file.size) + ')' + formatHint + ' — press Send');
      if (p.bar) {
        p.bar.dataset.nxMedia = marker;
        p.bar.classList.remove('hidden');
      }
      if (p.fileInput) p.fileInput.value = '';
      return;
    }

    var reader = new FileReader();
    reader.onload = function (evt) {
      staged[which] = { dataUrl: evt.target.result, marker: marker };
      if (p.thumb) p.thumb.src = marker === AUDIO ? AUDIO_ICON : VIDEO_ICON;
      setPreviewLabel(p.bar, (marker === AUDIO ? 'Audio' : 'Video') + ' attached — press Send');
      if (p.bar) {
        p.bar.dataset.nxMedia = marker;
        p.bar.classList.remove('hidden');
      }
    };
    reader.readAsDataURL(file);
    if (p.fileInput) p.fileInput.value = '';
  }

  document.addEventListener('change', function (e) {
    var input = e.target;
    if (!input || (input.id !== 'attach-image-input' && input.id !== 'pm-attach-image-input')) return;
    var file = input.files && input.files[0];
    if (!file) return;
    var type = String(file.type || '');
    var which = input.id === 'pm-attach-image-input' ? 'pm' : 'main';
    if (type.indexOf('audio/') !== 0 && type.indexOf('video/') !== 0) {
      // An image replaces any audio/video that was waiting. Leave the file
      // input alone: chat.js still needs it to read the image.
      var p = parts(which);
      staged[which] = null;
      if (p.bar) { p.bar.dataset.nxMedia = ''; p.bar.classList.add('hidden'); }
      if (p.thumb) p.thumb.removeAttribute('src');
      setPreviewLabel(p.bar, 'Image attached — press Send');
      return;
    }
    e.preventDefault();
    // chat.js would reject anything that is not an image.
    e.stopImmediatePropagation();
    stage(which, file);
  }, true);

  document.addEventListener('click', function (e) {
    var id = e.target && e.target.id;
    if (id === 'cancel-image-btn') clearStaged('main', true);
    else if (id === 'pm-cancel-image-btn') clearStaged('pm', true);
  }, true);

  // Dragging an audio or video file onto a composer works too.
  ['chat-form', 'pm-thread-form'].forEach(function (formId) {
    var form = document.getElementById(formId);
    if (!form) return;
    var which = formId === 'pm-thread-form' ? 'pm' : 'main';
    form.addEventListener('dragover', function (e) {
      if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') !== -1) e.preventDefault();
    });
    form.addEventListener('drop', function (e) {
      var files = e.dataTransfer && e.dataTransfer.files ? Array.prototype.slice.call(e.dataTransfer.files) : [];
      for (var i = 0; i < files.length; i++) {
        var type = String((files[i] && files[i].type) || '');
        if (type.indexOf('audio/') === 0 || type.indexOf('video/') === 0) {
          e.preventDefault();
          stage(which, files[i]);
          return;
        }
      }
    });
  });

  /* ------------------------------------------------------------- sending */
  function currentUser() {
    var live = window.nxChatCtx && window.nxChatCtx.user;
    return String(live || localStorage.getItem('chatUser') || '').trim();
  }

  function pmTarget() {
    var active = document.querySelector('#pm-convo-list .pm-convo-item.active-convo');
    var handle = active ? String(active.getAttribute('data-handle') || '') : '';
    var title = document.getElementById('pm-thread-title');
    var name = title ? String(title.textContent || '').trim() : '';
    if (!name && handle) name = handle.replace(/^@/, '').replace(/_/g, ' ');
    return { handle: handle, name: name };
  }

  async function post(path, body) {
    var res = await fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res;
  }

  function clearComposer(which) {
    var p = parts(which);
    if (p.input) {
      p.input.value = '';
      p.input.style.height = '';
      try { p.input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
    }
    clearStaged(which, true);
    if (p.fileInput) p.fileInput.value = '';
  }

  function newId() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return 'pm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
  }

  /* --------------------------------------------- sending the attachment */
  function uploadVideo(file, onProgress) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', API + '/media?u=' + encodeURIComponent(currentUser()));
      xhr.timeout = 600000;
      xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
      if (xhr.upload) {
        xhr.upload.onprogress = function (e) {
          if (e.lengthComputable && typeof onProgress === 'function') onProgress(e.loaded / e.total);
        };
      }
      xhr.onload = function () {
        var data = null;
        try { data = JSON.parse(xhr.responseText); } catch (e) {}
        if (xhr.status >= 200 && xhr.status < 300 && data && data.url) resolve(data.url);
        else reject(new Error((data && (data.message || data.error)) || ('Upload failed (' + xhr.status + ')')));
      };
      xhr.onerror = function () { reject(new Error('The upload could not reach the server.')); };
      xhr.ontimeout = function () { reject(new Error('The upload took too long.')); };
      xhr.send(file);
    });
  }

  // Hands the message something it can show: a hosted link for a real clip,
  // or the old inline copy for small files and as a last resort.
  async function prepareMedia(media, which) {
    if (!media || !media.file) return { marker: media.marker, src: media.dataUrl };
    var p = parts(which);
    var file = media.file;
    setPreviewLabel(p.bar, 'Uploading video… 0%');
    try {
      var url = await uploadVideo(file, function (part) {
        setPreviewLabel(p.bar, 'Uploading video… ' + Math.min(99, Math.round(part * 100)) + '%');
      });
      return { marker: media.marker, src: url };
    } catch (err) {
      setPreviewLabel(p.bar, 'Video attached (' + sizeLabel(file.size) + ') — press Send');
      var problem = new Error('video upload failed');
      problem.userMessage = String((err && err.message) || '') || 'That video could not be uploaded. Please try again.';
      throw problem;
    }
  }

  async function sendToGeneral(media) {
    var p = parts('main');
    var text = p.input ? p.input.value.trim() : '';
    if (text && typeof window.filterBadWords === 'function' && window.filterBadWords(text) !== text) {
      alert('Message blocked by filter! Please remove inappropriate language before sending.');
      return;
    }

    var ready = await prepareMedia(media, 'main');
    // One row, one bubble: the attachment and its caption travel together.
    await post('/messages', {
      username: currentUser(),
      content: ready.marker + ready.src + (text ? '\n' + text : '')
    });

    clearComposer('main');
    if (window.nxChatCtx && window.nxChatCtx.forceRefresh) await window.nxChatCtx.forceRefresh();
    var box = document.getElementById('chat-messages');
    if (box) box.scrollTop = box.scrollHeight;

    if (window.nxNotifyNewMessage) {
      window.nxNotifyNewMessage({
        title: currentUser(),
        body: text ? text.slice(0, 120) : (media.marker === AUDIO ? '[Audio]' : '[Video]'),
        tag: 'general-' + Date.now(),
        category: 'general'
      });
    }
  }

  async function sendToPm(media) {
    var p = parts('pm');
    var text = p.input ? p.input.value.trim() : '';
    var target = pmTarget();
    if (!target.name) { alert('Pick a conversation first.'); return; }

    var sender = currentUser();
    var ready = await prepareMedia(media, 'pm');
    // One PM row, one bubble: the attachment and its caption travel together.
    await post('/private-messages', {
      id: newId(),
      sender_username: sender,
      recipient_username: target.name,
      content: ready.marker + ready.src + (text ? '\n' + text : ''),
      is_read: 0,
      created_at: new Date().toISOString()
    });

    if (window.nxNotifyNewMessage) {
      window.nxNotifyNewMessage({
        username: target.name,
        title: 'New private message',
        body: 'Open chat to read it.',
        tag: 'pm-' + Date.now(),
        category: 'pm'
      });
    }

    clearComposer('pm');
    // The conversation list refreshes on its own; this reopens the same thread.
    if (target.handle && typeof window.openPmConversation === 'function') {
      window.openPmConversation(target.handle);
    }
  }

  document.addEventListener('submit', function (e) {
    var form = e.target;
    var which = form && form.id === 'chat-form' ? 'main'
      : (form && form.id === 'pm-thread-form' ? 'pm' : '');
    if (!which || !staged[which]) return;
    // An edit or another handler has already taken this submit.
    if (e.defaultPrevented) return;

    e.preventDefault();
    e.stopImmediatePropagation();
    if (sending) return;

    sending = true;
    var media = staged[which];
    var job = which === 'main' ? sendToGeneral(media) : sendToPm(media);
    job.catch(function (err) {
      console.error('Media send failed:', err);
      alert((err && err.userMessage) || 'Could not send that message. Please try again.');
    }).then(function () {
      sending = false;
    });
  }, true);

  /* ------------------------------------- Enter sends, Shift+Enter new line */
  function wireComposer(which) {
    var p = parts(which);
    if (!p.input || !p.form || p.input.dataset.nxEnterBound) return;
    p.input.dataset.nxEnterBound = '1';

    var grow = function () {
      p.input.style.height = 'auto';
      p.input.style.height = Math.min(p.input.scrollHeight || 44, 140) + 'px';
    };
    p.input.addEventListener('input', grow);
    p.input.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.defaultPrevented) return;
      // Enter picks a name while the @ mention list is open.
      var pop = document.getElementById('nx-mention-pop') || document.getElementById('mention-dropdown');
      if (pop && !pop.classList.contains('hidden') && pop.children.length) return;
      e.preventDefault();
      if (typeof p.form.requestSubmit === 'function') p.form.requestSubmit();
      else p.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    grow();
  }
  wireComposer('main');
  wireComposer('pm');

  /* ------------------------------------- friendly labels for media rows */
  function tidyMedia(root) {
    if (!root || root.nodeType !== 1) return;
    tidyBubbles(root);
    var rows = [];
    if (root.classList && root.classList.contains('message-wrapper')) rows.push(root);
    var found = root.querySelectorAll ? root.querySelectorAll('.message-wrapper') : [];
    for (var i = 0; i < found.length; i++) rows.push(found[i]);
    for (var r = 0; r < rows.length; r++) {
      var raw = rows[r].dataset.msgRaw || '';
      if (raw.indexOf(AUDIO) === 0 || raw.indexOf(VIDEO) === 0) {
        // Make the existing edit/copy guards treat this row as an attachment.
        rows[r].dataset.msgRaw = IMG;
      }
    }

    var previews = [];
    if (root.classList && root.classList.contains('pm-convo-preview')) previews.push(root);
    var list = root.querySelectorAll ? root.querySelectorAll('.pm-convo-preview') : [];
    for (var j = 0; j < list.length; j++) previews.push(list[j]);
    for (var k = 0; k < previews.length; k++) {
      var text = previews[k].textContent || '';
      if (text.indexOf(AUDIO) === 0) previews[k].textContent = '🎵 Audio';
      else if (text.indexOf(VIDEO) === 0) previews[k].textContent = '🎬 Video';
    }
  }

  function watchMedia(root) {
    if (!root) return;
    tidyMedia(root);
    try {
      new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var target = mutations[i].target;
          var host = target && target.closest ? target.closest('.message-text-bubble') : null;
          if (host) trimBubble(host);
          for (var j = 0; j < mutations[i].addedNodes.length; j++) {
            tidyMedia(mutations[i].addedNodes[j]);
          }
        }
      }).observe(root, { childList: true, subtree: true });
    } catch (e) {}
  }
  watchMedia(document.getElementById('chat-messages'));
  watchMedia(document.getElementById('pm-thread-messages'));
  watchMedia(document.getElementById('pm-convo-list'));

  /* -------------------------------- notifications say [Audio] not raw data */
  function wrapNotifications() {
    var base = window.showChatNotification;
    if (typeof base !== 'function' || base.__nxMediaPreview) return;
    var wrapped = function (title, body, tag, options) {
      var clean = String(body == null ? '' : body)
        .replace(/^\[\[AUDIO\]\].*/, '[Audio]')
        .replace(/^\[\[VIDEO\]\].*/, '[Video]');
      return base.call(this, title, clean, tag, options);
    };
    wrapped.__nxMediaPreview = true;
    window.showChatNotification = wrapped;
  }
  wrapNotifications();
  document.addEventListener('DOMContentLoaded', wrapNotifications);
})();
