(function () {
  const RELEASES_URL = 'https://github.com/omarhawraz/omara-private-browser/releases/latest';
  const RELEASES_API = 'https://api.github.com/repos/omarhawraz/omara-private-browser/releases/latest';

  function detectOS() {
    const ua = (navigator.userAgent || '').toLowerCase();
    const platform = (navigator.platform || '').toLowerCase();
    if (platform.includes('win') || ua.includes('windows')) return 'windows';
    if (platform.includes('mac') || ua.includes('mac os') || ua.includes('macintosh')) return 'mac';
    if (platform.includes('linux') || ua.includes('linux')) return 'linux';
    return 'windows';
  }

  const osMeta = {
    windows: {
      buttonLabel: 'Download for Windows — Free',
      note: 'Detected Windows · 1-click installer (.exe) · Free & zero login',
    },
    mac: {
      buttonLabel: 'Download for Mac — Free',
      note: 'Detected macOS · Drag-to-Applications (.dmg) · Free & zero login',
    },
    linux: {
      buttonLabel: 'Download for Linux — Free',
      note: 'Detected Linux · AppImage & .deb available · Free & zero login',
    },
  };

  function selectOsTab(os) {
    const tabs = document.querySelectorAll('.os-tab');
    const panels = document.querySelectorAll('.os-panel');
    tabs.forEach((tab) => {
      const isActive = tab.getAttribute('data-os') === os;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-selected', String(isActive));
    });
    panels.forEach((panel) => {
      const isActive = panel.id === `panel-${os}`;
      panel.classList.toggle('active', isActive);
      panel.hidden = !isActive;
    });
  }

  const detected = detectOS();
  const heroLabel = document.getElementById('hero-download-label');
  const osNote = document.getElementById('detected-os-note');
  if (heroLabel && osMeta[detected]) {
    heroLabel.textContent = osMeta[detected].buttonLabel;
  }
  if (osNote && osMeta[detected]) {
    osNote.textContent = osMeta[detected].note;
  }

  selectOsTab(detected);

  document.querySelectorAll('.os-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const targetOs = tab.getAttribute('data-os');
      if (targetOs) selectOsTab(targetOs);
    });
  });

  // Automatically link buttons straight to the direct installer file once a GitHub Release exists
  fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } })
    .then((res) => (res.ok ? res.json() : null))
    .then((release) => {
      if (!release || !Array.isArray(release.assets) || release.assets.length === 0) return;

      const findAsset = (pred) => release.assets.find((a) => a && a.name && pred(a.name.toLowerCase()));
      const winAsset =
        findAsset((n) => n.endsWith('.exe') && n.includes('setup')) ||
        findAsset((n) => n.endsWith('.exe'));
      const macArmAsset = findAsset((n) => n.endsWith('.dmg') && n.includes('arm64'));
      const macAnyAsset = macArmAsset || findAsset((n) => n.endsWith('.dmg'));
      const linuxAsset = findAsset((n) => n.endsWith('.deb')) || findAsset((n) => n.endsWith('.appimage'));

      const directByOs = {
        windows: winAsset?.browser_download_url || RELEASES_URL,
        mac: macAnyAsset?.browser_download_url || RELEASES_URL,
        linux: linuxAsset?.browser_download_url || RELEASES_URL,
      };

      const heroBtn = document.getElementById('hero-download-btn');
      const navBtn = document.getElementById('nav-download-btn');
      const footerBtn = document.getElementById('footer-download-btn');
      const winBtn = document.getElementById('download-windows-btn');
      const macBtn = document.getElementById('download-mac-btn');
      const linuxBtn = document.getElementById('download-linux-btn');

      if (heroBtn) heroBtn.setAttribute('href', directByOs[detected]);
      if (navBtn) navBtn.setAttribute('href', directByOs[detected]);
      if (footerBtn) footerBtn.setAttribute('href', directByOs[detected]);
      if (winBtn && winAsset) winBtn.setAttribute('href', winAsset.browser_download_url);
      if (macBtn && macAnyAsset) macBtn.setAttribute('href', macAnyAsset.browser_download_url);
      if (linuxBtn && linuxAsset) linuxBtn.setAttribute('href', linuxAsset.browser_download_url);
    })
    .catch(() => {
      // Fallback safely to the GitHub Releases page
    });
})();
