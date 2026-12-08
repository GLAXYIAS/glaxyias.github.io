  const settingsBtn = document.getElementById('settingsBtn');
  if (settingsBtn) {
    const closeSettingsModal = () => {
      const modal = document.getElementById('settingsModal');
      if (modal) modal.style.display = 'none';
    };

    const openSettingsModal = (e) => {
      if (e) e.preventDefault();

      let modal = document.getElementById('settingsModal');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'settingsModal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'Settings');
        modal.style = 'position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(10,10,10,0.95); z-index:2147483600; display:none; align-items:center; justify-content:center; font-family:sans-serif; padding:18px; box-sizing:border-box;';
        document.body.appendChild(modal);
      }

      modal.innerHTML = `
        <div style="background:#0d0d0d; border:2px solid #8b00ff; border-radius:16px; width:100%; max-width:900px; height:82vh; max-height:calc(100vh - 36px); position:relative; box-shadow:0 0 30px rgba(139,0,255,0.3); display:flex; flex-direction:column; overflow:hidden;">
          <div style="padding:16px 22px; border-bottom:1px solid rgba(139,0,255,0.2); display:flex; justify-content:space-between; align-items:center; gap:12px;">
            <h2 style="color:#8b00ff; margin:0; font-size:1.35rem;">Control Panel Configuration</h2>
            <div style="display:flex; align-items:center; gap:14px; margin-left:auto;">
              <a href="/Settings/settings.html" style="color:#ffb25e; font-size:0.85rem; text-decoration:underline; white-space:nowrap;">Open full page</a>
              <button id="closeSettings" aria-label="Close settings" style="background:none; border:none; color:#ff3333; font-size:28px; font-weight:bold; cursor:pointer; line-height:1;">&times;</button>
            </div>
          </div>
          <div id="modal-settings-content" style="flex:1; min-height:0; overflow-y:auto; color:#ffb25e; padding:0;"></div>
        </div>
      `;
      modal.style.display = 'flex';

      const box = document.getElementById('modal-settings-content');
      if (!box) return;
      box.innerHTML = '<p style="color:#8b00ff; font-weight:bold; padding:24px;">Loading settings...</p>';

      const closeBtn = document.getElementById('closeSettings');
      if (closeBtn) closeBtn.onclick = closeSettingsModal;

      modal.onclick = (ev) => { if (ev.target === modal) closeSettingsModal(); };
      if (!modal._nxEsc) {
        modal._nxEsc = (ev) => { if (ev.key === 'Escape') closeSettingsModal(); };
        document.addEventListener('keydown', modal._nxEsc);
      }

      const showFallback = () => {
        box.innerHTML = '<div style="padding:26px; font-family:sans-serif;">' +
          '<p style="color:#ffb25e; font-size:1rem; margin:0 0 16px;">The settings panel did not load. Use the full settings page instead.</p>' +
          '<a href="/Settings/settings.html" style="display:inline-block; background:#8b00ff; color:#fff; padding:12px 18px; border-radius:8px; text-decoration:none; font-weight:bold;">Open the settings page</a>' +
          '</div>';
      };

      fetch('/Settings/settings.html?nxmodal=1', { cache: 'no-store' })
        .then((res) => {
          if (!res.ok) throw new Error('Settings request failed: ' + res.status);
          return res.text();
        })
        .then((html) => {
          if (!document.body.contains(modal) || modal.style.display === 'none') return;

          const doc = new DOMParser().parseFromString(html, 'text/html');
          const wrap = document.createElement('div');
          wrap.className = 'nx-settings-inline';
          wrap.style.cssText = 'padding:20px 18px 40px; box-sizing:border-box; min-height:100%; background:#000; color:#ffb25e; font-family:sans-serif;';

          Array.from(doc.body.children).forEach((node) => {
            if (node.tagName === 'SCRIPT' || node.tagName === 'LINK') return;
            wrap.appendChild(document.importNode(node, true));
          });

          Array.from(wrap.querySelectorAll('a')).forEach((a) => {
            const label = (a.textContent || '').replace(/\s+/g, ' ').trim();
            if (/return home/i.test(label) || a.getAttribute('href') === '../index.html') a.style.display = 'none';
          });

          box.innerHTML = '';
          box.appendChild(wrap);

          if (!document.getElementById('nx-settings-backgrounds-css')) {
            const link = document.createElement('link');
            link.id = 'nx-settings-backgrounds-css';
            link.rel = 'stylesheet';
            link.href = '/Settings/backgrounds.css?v=20261125bggrid';
            document.head.appendChild(link);
          }

          const script = document.createElement('script');
          script.src = '/Settings/standalone-settings.js?nxmodal=' + Date.now();
          script.onerror = () => { /* the page still shows even if the controls do not start */ };
          document.body.appendChild(script);
        })
        .catch(showFallback);
    };

    settingsBtn.onclick = openSettingsModal;
  }
