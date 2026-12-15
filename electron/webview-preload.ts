/**
 * Lightweight privacy cosmetic script injected into Omara Chromium webviews.
 * Hides intrusive cookie-consent nags and empty ad slots without interfering
 * with video playback, logins, or modern web app interactivity.
 */
const COSMETIC_STYLE_ID = 'omara-cosmetic-shield-style';

const COSMETIC_CSS = `
  /* Common cookie-consent nag overlays */
  #onetrust-consent-sdk,
  #CybotCookiebotDialog,
  .qc-cmp2-container,
  #sp_message_container_*,
  [id*="cookie-banner"],
  [class*="cookie-banner"],
  [id*="cookie-consent-banner"],
  /* Static display ad containers */
  ins.adsbygoogle,
  [data-ad-slot],
  [data-ad-client],
  [aria-label="Advertisement"],
  .ytp-ad-overlay-container,
  .ytp-ad-text-overlay,
  ytd-ad-slot-renderer,
  ytd-banner-promo-renderer,
  ytd-display-ad-renderer,
  ytd-promoted-sparkles-web-renderer,
  ytd-in-feed-ad-layout-renderer,
  #player-ads,
  #masthead-ad {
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
    // Ignore restricted documents (PDF viewer, blank frames)
  }
}

function skipYouTubeAdIfPresent(): void {
  try {
    if (!location.hostname.includes('youtube.com')) return;
    const skipBtn = document.querySelector<HTMLButtonElement>(
      '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern'
    );
    if (skipBtn && skipBtn.offsetParent !== null) {
      skipBtn.click();
    }
  } catch {
    // Non-fatal
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', injectCosmeticShield, { once: true });
} else {
  injectCosmeticShield();
}

window.addEventListener('load', () => {
  injectCosmeticShield();
  if (location.hostname.includes('youtube.com')) {
    window.setInterval(skipYouTubeAdIfPresent, 900);
  }
});
