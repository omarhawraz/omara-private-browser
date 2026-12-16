/**
 * Global zero-overhead tactile click/tap ripple feedback for Omara Private Browser.
 * Attaches a single delegated pointerdown listener so every button, tab, and clickable card
 * feels alive and responsive without adding React state re-renders.
 */
let initialized = false;

export function initOmaraTapMotion(): void {
  if (initialized || typeof window === 'undefined' || typeof document === 'undefined') return;
  initialized = true;

  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }

  document.addEventListener(
    'pointerdown',
    (event: PointerEvent) => {
      if (event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const interactive = target.closest<HTMLElement>(
        'button:not(:disabled), [role="button"]:not([aria-disabled="true"]), .omara-tap-target'
      );
      if (!interactive) return;

      // Skip tiny icon buttons under 18px, toggle switches, or elements opting out
      const rect = interactive.getBoundingClientRect();
      if (
        rect.width < 18 ||
        rect.height < 18 ||
        interactive.getAttribute('role') === 'switch' ||
        interactive.dataset.noRipple === 'true'
      ) {
        return;
      }

      // Ensure positioning context without breaking fixed/absolute elements
      const computedPos = window.getComputedStyle(interactive).position;
      if (computedPos === 'static') {
        interactive.style.position = 'relative';
      }
      if (window.getComputedStyle(interactive).overflow === 'visible') {
        interactive.classList.add('omara-ripple-host');
      }

      const size = Math.max(rect.width, rect.height) * 1.45;
      const x = event.clientX - rect.left - size / 2;
      const y = event.clientY - rect.top - size / 2;

      const ripple = document.createElement('span');
      ripple.className = 'omara-tap-ripple';
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${x}px`;
      ripple.style.top = `${y}px`;
      interactive.appendChild(ripple);

      window.setTimeout(() => {
        ripple.remove();
      }, 480);
    },
    { passive: true, capture: true }
  );
}
