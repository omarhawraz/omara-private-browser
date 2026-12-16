import { ipcRenderer } from 'electron';

/**
 * Omara Privacy Shield, Anti-Fingerprinting & Trackpad Gesture Preload for Chromium Webviews.
 * - Hides intrusive cookie-consent nags, display ads, and promoted feed items
 * - Auto-skips and neutralizes YouTube ad overlays & mid-roll skips cleanly
 * - Hardens browser APIs against canvas/hardware/battery fingerprinting & tracking beacons
 * - Detects two-finger trackpad horizontal swipes (Back / Forward) without breaking horizontal scrollers
 */
const COSMETIC_STYLE_ID = 'omara-cosmetic-shield-style';

const COSMETIC_CSS = `
  /* Common cookie-consent nag overlays */
  #onetrust-consent-sdk,
  #CybotCookiebotDialog,
  #CybotCookiebotDialogBodyUnderlay,
  .qc-cmp2-container,
  #didomi-host,
  .truste_overlay,
  .truste_box_overlay,
  [id^="sp_message_container_"],
  [id*="cookie-banner"],
  [class*="cookie-banner"],
  [id*="cookie-consent-banner"],
  [class*="cookie-consent-banner"],
  /* Display ad containers & native sponsored blocks */
  ins.adsbygoogle,
  [data-ad-slot],
  [data-ad-client],
  [data-ad-unit],
  [aria-label="Advertisement"],
  [aria-label="Sponsored"],
  .taboola-widget,
  .OUTBRAIN,
  .ob-widget,
  /* YouTube ads & promo banners */
  .ytp-ad-overlay-container,
  .ytp-ad-text-overlay,
  .ytp-ad-message-container,
  ytd-ad-slot-renderer,
  ytd-banner-promo-renderer,
  ytd-display-ad-renderer,
  ytd-promoted-sparkles-web-renderer,
  ytd-promoted-video-renderer,
  ytd-in-feed-ad-layout-renderer,
  ytd-action-companion-ad-renderer,
  ytd-companion-slot-renderer,
  ytd-statement-banner-renderer,
  #player-ads,
  #masthead-ad,
  .ytd-merch-shelf-renderer {
    display: none !important;
  }
`;

function injectCosmeticShield(): void {
  try {
    if (document.getElementById(COSMETIC_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = COSMETIC_STYLE_ID;
    style.textContent = COSMETIC_CSS;
    (document.head || document.documentElement)?.appendChild(style);
  } catch {
    // Ignore restricted documents
  }
}

function injectAntiFingerprintingGuards(): void {
  try {
    const script = document.createElement('script');
    script.textContent = `
      (() => {
        try {
          // 1. Neutralize Battery Status API tracking
          if (navigator.getBattery) {
            Object.defineProperty(navigator, 'getBattery', {
              value: () => Promise.reject(new Error('Disabled by Omara Privacy Shield')),
              configurable: true,
            });
          }

          // 2. Clamp hardware fingerprinting surface to common baseline values
          try {
            Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 4, configurable: true });
          } catch {}
          try {
            if ('deviceMemory' in navigator) {
              Object.defineProperty(navigator, 'deviceMemory', { get: () => 8, configurable: true });
            }
          } catch {}

          // 3. Block tracking beacons to known analytics/ad endpoints
          if (typeof navigator.sendBeacon === 'function') {
            const origBeacon = navigator.sendBeacon.bind(navigator);
            const blockedBeaconRe = /(doubleclick|google-analytics|googletagmanager|hotjar|mixpanel|segment|clarity\\.ms|facebook\\.com\\/tr|tiktok|amplitude|fullstory|pagead|api\\/stats\\/ads)/i;
            navigator.sendBeacon = function(url, data) {
              if (typeof url === 'string' && blockedBeaconRe.test(url)) {
                return true;
              }
              return origBeacon(url, data);
            };
          }

          // 4. Subtle deterministic per-session canvas fingerprint noise (1px LSB jitter)
          const seed = Math.floor(Math.random() * 5) + 1;
          const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
          HTMLCanvasElement.prototype.toDataURL = function(...args) {
            try {
              if (this.width > 0 && this.height > 0 && this.width <= 400 && this.height <= 400) {
                const ctx = this.getContext('2d');
                if (ctx) {
                  const img = ctx.getImageData(0, 0, 1, 1);
                  img.data[0] = (img.data[0] ^ seed) & 255;
                  ctx.putImageData(img, 0, 0);
                }
              }
            } catch {}
            return origToDataURL.apply(this, args);
          };
        } catch {}
      })();
    `;
    (document.documentElement || document.head)?.appendChild(script);
    script.remove();
  } catch {
    // Non-fatal
  }
}

function neutralizeYouTubeAdIfPresent(): void {
  try {
    if (!location.hostname.includes('youtube.com')) return;

    const skipBtn = document.querySelector<HTMLButtonElement>(
      '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, button.ytp-ad-skip-button-modern'
    );
    if (skipBtn && skipBtn.offsetParent !== null) {
      skipBtn.click();
    }

    const player = document.querySelector('.html5-video-player');
    if (player && player.classList.contains('ad-showing')) {
      const video = player.querySelector<HTMLVideoElement>('video');
      if (video) {
        video.muted = true;
        if (Number.isFinite(video.duration) && video.duration > 0) {
          video.currentTime = video.duration;
        }
      }
    }
  } catch {
    // Non-fatal
  }
}

function canAncestorScrollHorizontally(target: EventTarget | null, deltaX: number): boolean {
  let node = target instanceof Element ? target : null;
  while (node && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const overflowX = style.overflowX;
    if (
      (overflowX === 'auto' || overflowX === 'scroll' || overflowX === 'overlay') &&
      node.scrollWidth > node.clientWidth + 2
    ) {
      if (deltaX < 0 && node.scrollLeft > 1) return true;
      if (deltaX > 0 && node.scrollLeft + node.clientWidth < node.scrollWidth - 2) return true;
    }
    node = node.parentElement;
  }
  const root = document.scrollingElement || document.documentElement;
  if (root && root.scrollWidth > root.clientWidth + 2) {
    if (deltaX < 0 && root.scrollLeft > 1) return true;
    if (deltaX > 0 && root.scrollLeft + root.clientWidth < root.scrollWidth - 2) return true;
  }
  return false;
}

function installTrackpadSwipeGestures(): void {
  const THRESHOLD = 130;
  const COOLDOWN_MS = 650;
  let accumX = 0;
  let activeDirection: 'back' | 'forward' | null = null;
  let resetTimer: number | null = null;
  let cooldownUntil = 0;

  const cancelSwipe = () => {
    if (activeDirection) {
      ipcRenderer.sendToHost('omara:swipe-gesture', {
        phase: 'cancel',
        direction: activeDirection,
        progress: 0,
      });
    }
    accumX = 0;
    activeDirection = null;
  };

  window.addEventListener(
    'wheel',
    (e: WheelEvent) => {
      // Ignore pinch-to-zoom (ctrlKey) and vertical-dominant scrolls
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const now = Date.now();
      if (now < cooldownUntil) return;

      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      if (absX < 3 || absX <= absY * 1.25) {
        if (absY > 14 && activeDirection) {
          cancelSwipe();
        }
        return;
      }

      if (canAncestorScrollHorizontally(e.target, e.deltaX)) {
        if (activeDirection) cancelSwipe();
        return;
      }

      // Two-finger slide right (deltaX < 0) = Back; slide left (deltaX > 0) = Forward
      const dir: 'back' | 'forward' = e.deltaX < 0 ? 'back' : 'forward';
      if (activeDirection && activeDirection !== dir) {
        accumX = 0;
      }
      activeDirection = dir;
      accumX += absX;

      const progress = Math.min(1, accumX / THRESHOLD);
      ipcRenderer.sendToHost('omara:swipe-gesture', {
        phase: 'move',
        direction: dir,
        progress,
      });

      if (resetTimer !== null) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        if (accumX >= THRESHOLD && activeDirection) {
          const committedDir = activeDirection;
          cooldownUntil = Date.now() + COOLDOWN_MS;
          accumX = 0;
          activeDirection = null;
          ipcRenderer.sendToHost('omara:swipe-gesture', {
            phase: 'commit',
            direction: committedDir,
            progress: 1,
          });
        } else {
          cancelSwipe();
        }
      }, 145);
    },
    { passive: true }
  );
}

injectAntiFingerprintingGuards();
installTrackpadSwipeGestures();

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', injectCosmeticShield, { once: true });
} else {
  injectCosmeticShield();
}

window.addEventListener('load', () => {
  injectCosmeticShield();
  if (location.hostname.includes('youtube.com')) {
    window.setInterval(neutralizeYouTubeAdIfPresent, 600);
  }
});
