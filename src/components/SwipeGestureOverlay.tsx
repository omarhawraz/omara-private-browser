import React, { useEffect } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';

export interface SwipeGestureState {
  direction: 'back' | 'forward';
  progress: number; // 0..1
  committed?: boolean;
}

interface SwipeGestureOverlayProps {
  swipeState: SwipeGestureState | null;
  canGoBack: boolean;
  canGoForward: boolean;
  onUpdateSwipe: (next: SwipeGestureState | null) => void;
  onNavigate: (direction: 'back' | 'forward') => void;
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
  return false;
}

/**
 * Handles two-finger trackpad swipes & touchscreen edge swipes on internal Omara pages
 * and renders the live left/right edge navigation pill for BOTH live webviews and internal tabs.
 */
export default function SwipeGestureOverlay({
  swipeState,
  canGoBack,
  canGoForward,
  onUpdateSwipe,
  onNavigate,
}: SwipeGestureOverlayProps) {
  useEffect(() => {
    const THRESHOLD = 130;
    const COOLDOWN_MS = 650;
    let accumX = 0;
    let activeDir: 'back' | 'forward' | null = null;
    let resetTimer: number | null = null;
    let cooldownUntil = 0;

    // Trackpad two-finger horizontal wheel listener for internal Omara pages
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const now = Date.now();
      if (now < cooldownUntil) return;

      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      if (absX < 3 || absX <= absY * 1.25) {
        if (absY > 14 && activeDir) {
          activeDir = null;
          accumX = 0;
          onUpdateSwipe(null);
        }
        return;
      }

      if (canAncestorScrollHorizontally(e.target, e.deltaX)) {
        if (activeDir) {
          activeDir = null;
          accumX = 0;
          onUpdateSwipe(null);
        }
        return;
      }

      // Two-finger slide right (deltaX < 0) = Back; slide left (deltaX > 0) = Forward
      const dir: 'back' | 'forward' = e.deltaX < 0 ? 'back' : 'forward';
      if (activeDir && activeDir !== dir) {
        accumX = 0;
      }
      activeDir = dir;
      accumX += absX;

      const progress = Math.min(1, accumX / THRESHOLD);
      onUpdateSwipe({ direction: dir, progress });

      if (resetTimer !== null) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        if (accumX >= THRESHOLD && activeDir) {
          const committedDir = activeDir;
          cooldownUntil = Date.now() + COOLDOWN_MS;
          activeDir = null;
          accumX = 0;
          onUpdateSwipe({ direction: committedDir, progress: 1, committed: true });
          onNavigate(committedDir);
          window.setTimeout(() => onUpdateSwipe(null), 220);
        } else {
          activeDir = null;
          accumX = 0;
          onUpdateSwipe(null);
        }
      }, 145);
    };

    // Touchscreen edge-swipe listener (for touch laptops / tablets)
    let touchStartX = 0;
    let touchStartY = 0;
    let touchDir: 'back' | 'forward' | null = null;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      touchStartX = t.clientX;
      touchStartY = t.clientY;
      if (t.clientX <= 28) {
        touchDir = 'back';
      } else if (t.clientX >= window.innerWidth - 28) {
        touchDir = 'forward';
      } else {
        touchDir = null;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!touchDir || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - touchStartX;
      const dy = Math.abs(t.clientY - touchStartY);
      if (dy > 60) {
        touchDir = null;
        onUpdateSwipe(null);
        return;
      }
      const dist = touchDir === 'back' ? Math.max(0, dx) : Math.max(0, -dx);
      if (dist > 8) {
        onUpdateSwipe({ direction: touchDir, progress: Math.min(1, dist / 95) });
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!touchDir) return;
      const t = e.changedTouches[0];
      const dx = t ? t.clientX - touchStartX : 0;
      const dist = touchDir === 'back' ? Math.max(0, dx) : Math.max(0, -dx);
      const dir = touchDir;
      touchDir = null;
      if (dist >= 85) {
        onUpdateSwipe({ direction: dir, progress: 1, committed: true });
        onNavigate(dir);
        window.setTimeout(() => onUpdateSwipe(null), 220);
      } else {
        onUpdateSwipe(null);
      }
    };

    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });

    return () => {
      if (resetTimer !== null) window.clearTimeout(resetTimer);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [onNavigate, onUpdateSwipe]);

  if (!swipeState || swipeState.progress <= 0.04) return null;

  const isBack = swipeState.direction === 'back';
  const canNavigate = isBack ? canGoBack : canGoForward;
  const eased = Math.min(1, swipeState.progress);
  const ready = eased >= 0.96 && canNavigate;
  const slidePx = Math.round(eased * (canNavigate ? 56 : 24));
  const circumference = 2 * Math.PI * 19;
  const dashOffset = circumference * (1 - eased);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-y-0 z-[90] flex items-center"
      style={{
        left: isBack ? 0 : undefined,
        right: !isBack ? 0 : undefined,
      }}
    >
      <div
        className="flex items-center gap-2 px-3 py-2 rounded-full shadow-2xl border backdrop-blur-md transition-transform duration-75"
        style={{
          transform: isBack
            ? `translate3d(${slidePx - 42}px, 0, 0) scale(${ready ? 1.07 : 0.96 + eased * 0.04})`
            : `translate3d(${42 - slidePx}px, 0, 0) scale(${ready ? 1.07 : 0.96 + eased * 0.04})`,
          opacity: canNavigate ? Math.min(1, 0.35 + eased * 0.75) : Math.min(0.45, eased * 0.45),
          backgroundColor: ready ? 'var(--omara-accent)' : 'var(--omara-ntp-surface)',
          borderColor: ready ? 'var(--omara-accent)' : 'var(--omara-border)',
          color: ready ? 'var(--omara-accent-fg)' : 'var(--omara-toolbar-text)',
        }}
      >
        <div className="relative w-10 h-10 flex items-center justify-center">
          <svg className="absolute inset-0 w-10 h-10 -rotate-90" viewBox="0 0 44 44">
            <circle
              cx="22"
              cy="22"
              r="19"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.16"
              strokeWidth="2.5"
            />
            <circle
              cx="22"
              cy="22"
              r="19"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          {isBack ? (
            <ArrowLeft className="w-4 h-4 relative z-10" />
          ) : (
            <ArrowRight className="w-4 h-4 relative z-10" />
          )}
        </div>
        {eased > 0.45 && (
          <span className="text-xs font-semibold pr-1.5 tracking-tight">
            {isBack ? 'Back' : 'Forward'}
          </span>
        )}
      </div>
    </div>
  );
}
