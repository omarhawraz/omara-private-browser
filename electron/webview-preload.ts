/**
 * Omara Privacy Shield & Anti-Fingerprinting Preload Script for Chromium Webviews.
 * - Hides intrusive cookie-consent nags, display ads, and promoted feed items
 * - Auto-skips and neutralizes YouTube ad overlays & mid-roll skips cleanly
 * - Hardens browser APIs against canvas/hardware/battery fingerprinting & tracking beacons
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

    // 1. Click Skip Ad immediately when present
    const skipBtn = document.querySelector<HTMLButtonElement>(
      '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, button.ytp-ad-skip-button-modern'
    );
    if (skipBtn && skipBtn.offsetParent !== null) {
      skipBtn.click();
    }

    // 2. If an ad slot is currently playing, mute & fast-forward straight to the end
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

injectAntiFingerprintingGuards();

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
