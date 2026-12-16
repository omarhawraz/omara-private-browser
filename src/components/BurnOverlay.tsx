import React, { useEffect, useRef, useState } from 'react';
import { Flame, ShieldCheck } from 'lucide-react';

export type BurnAnimationStyle = 'flame' | 'vortex' | 'ash';

export const BURN_ANIMATION_STYLES: { id: BurnAnimationStyle; label: string; desc: string }[] = [
  { id: 'flame', label: 'Flame Sweep', desc: 'Rising fire wall & embers' },
  { id: 'vortex', label: 'Ember Vortex', desc: 'Swirling amber implosion' },
  { id: 'ash', label: 'Ash Dissolve', desc: 'Fast scorch & ash drift' },
];

interface BurnOverlayProps {
  style: BurnAnimationStyle;
  tabCount: number;
  onPeakWipe: () => void;
  onComplete: () => void;
}

interface EmberParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  hue: number;
  phase: number;
  angle: number;
  radius: number;
  angularVel: number;
  isAsh: boolean;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
}

function easeInOutQuart(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 8 * c * c * c * c : 1 - Math.pow(-2 * c + 2, 4) / 2;
}

export default function BurnOverlay({
  style,
  tabCount,
  onPeakWipe,
  onComplete,
}: BurnOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wipedRef = useRef(false);
  const completedRef = useRef(false);
  const [phaseLabel, setPhaseLabel] = useState<'burning' | 'clean'>('burning');

  const onPeakWipeRef = useRef(onPeakWipe);
  const onCompleteRef = useRef(onComplete);
  onPeakWipeRef.current = onPeakWipe;
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const triggerWipe = () => {
      if (wipedRef.current) return;
      wipedRef.current = true;
      setPhaseLabel('clean');
      onPeakWipeRef.current();
    };

    const finish = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      triggerWipe();
      onCompleteRef.current();
    };

    if (reducedMotion) {
      const t1 = window.setTimeout(triggerWipe, 140);
      const t2 = window.setTimeout(finish, 340);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) {
      triggerWipe();
      const t = window.setTimeout(finish, 260);
      return () => window.clearTimeout(t);
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const totalDurationMs = style === 'ash' ? 980 : style === 'vortex' ? 1280 : 1380;
    const wipePoint = style === 'ash' ? 0.46 : 0.5;
    const startTime = performance.now();

    // Seed particles cleanly once per burn
    const particleCount = style === 'vortex' ? 120 : 105;
    const maxRadius = Math.hypot(width, height) * 0.62;
    const particles: EmberParticle[] = Array.from({ length: particleCount }, (_, i) => {
      const angle = (i / particleCount) * Math.PI * 2 + Math.random() * 0.5;
      const radius = maxRadius * (0.25 + Math.random() * 0.85);
      return {
        x: Math.random() * width,
        y: height + Math.random() * height * 0.35,
        vx: (Math.random() - 0.5) * 90,
        vy: -(240 + Math.random() * 440),
        size: 1.8 + Math.random() * 4.4,
        alpha: 0.6 + Math.random() * 0.4,
        hue: 14 + Math.random() * 34, // deep orange -> warm amber gold
        phase: Math.random() * Math.PI * 2,
        angle,
        radius,
        angularVel: (2.2 + Math.random() * 2.8) * (i % 2 === 0 ? 1 : 0.75),
        isAsh: i % 3 === 0,
      };
    });

    const drawFlameWave = (
      baseY: number,
      amp: number,
      freq: number,
      speed: number,
      timeSec: number,
      gradTop: string,
      gradMid: string,
      gradBot: string,
      globalAlpha: number
    ) => {
      ctx.save();
      ctx.globalAlpha = globalAlpha;
      ctx.beginPath();
      ctx.moveTo(0, height + 20);
      const step = Math.max(16, Math.floor(width / 46));
      for (let x = 0; x <= width + step; x += step) {
        const wave1 = Math.sin(x * freq + timeSec * speed) * amp;
        const wave2 = Math.cos(x * freq * 1.9 - timeSec * speed * 1.35) * (amp * 0.48);
        const wave3 = Math.sin(x * freq * 0.55 + timeSec * speed * 0.7) * (amp * 0.35);
        const y = baseY + wave1 + wave2 + wave3;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width + 20, height + 20);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, Math.min(baseY - amp * 2, height), 0, height);
      grad.addColorStop(0, gradTop);
      grad.addColorStop(0.35, gradMid);
      grad.addColorStop(1, gradBot);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    };

    let rafId = 0;
    let lastTs = startTime;

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / totalDurationMs);
      const timeSec = elapsed / 1000;

      if (progress >= wipePoint && !wipedRef.current) {
        triggerWipe();
      }

      ctx.clearRect(0, 0, width, height);

      if (style === 'flame') {
        // Phase A (0 -> 0.52): Rising volumetric flame wall consumes screen
        // Phase B (0.52 -> 1.0): Curtain lifts & dissolves upward cleanly
        const riseT = Math.min(1, progress / 0.52);
        const fadeT = progress <= 0.52 ? 0 : (progress - 0.52) / 0.48;
        const riseEase = easeInOutQuart(riseT);
        const fadeAlpha = 1 - easeOutCubic(fadeT);

        // Warm atmospheric heat glow behind the flame wall
        const glowAlpha =
          progress <= 0.52
            ? Math.min(0.92, riseEase * 1.1)
            : Math.max(0, 0.92 * fadeAlpha);
        const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
        bgGrad.addColorStop(0, `rgba(28, 12, 6, ${glowAlpha * 0.92})`);
        bgGrad.addColorStop(0.55, `rgba(124, 34, 12, ${glowAlpha * 0.95})`);
        bgGrad.addColorStop(1, `rgba(222, 88, 51, ${glowAlpha})`);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        const liftOffset = fadeT > 0 ? easeOutCubic(fadeT) * height * 0.95 : 0;
        const primaryTopY = height * (1.08 - riseEase * 1.32) - liftOffset;

        // 1. Deep outer crimson-orange flame tongue
        drawFlameWave(
          primaryTopY - 36,
          44,
          0.008,
          6.8,
          timeSec,
          'rgba(222, 88, 51, 0.95)',
          'rgba(184, 52, 22, 0.98)',
          'rgba(48, 16, 8, 1)',
          fadeAlpha
        );

        // 2. Mid warm Omara amber flame tongue
        drawFlameWave(
          primaryTopY + 26,
          36,
          0.011,
          8.6,
          timeSec + 0.7,
          'rgba(245, 158, 11, 0.92)',
          'rgba(222, 88, 51, 0.96)',
          'rgba(120, 32, 10, 0.98)',
          fadeAlpha * 0.95
        );

        // 3. Bright white-gold core flame near the base
        drawFlameWave(
          primaryTopY + 110,
          28,
          0.015,
          10.4,
          timeSec + 1.4,
          'rgba(254, 243, 199, 0.85)',
          'rgba(251, 191, 36, 0.88)',
          'rgba(217, 119, 6, 0.9)',
          fadeAlpha * 0.82
        );

        // 4. Floating glowing sparks & embers
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const p of particles) {
          p.y += p.vy * dt * (1 + riseEase * 0.45);
          p.x += (p.vx + Math.sin(timeSec * 5 + p.phase) * 55) * dt;
          if (p.y < -30 && progress < 0.65) {
            p.y = height + Math.random() * 40;
            p.x = Math.random() * width;
          }
          const flicker = 0.65 + 0.35 * Math.sin(timeSec * 14 + p.phase);
          const alpha = p.alpha * flicker * (progress > 0.65 ? fadeAlpha * 1.15 : 1);
          if (alpha <= 0.02) continue;

          const rad = p.size * (1.2 + flicker * 0.5);
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad * 2.4);
          g.addColorStop(0, `hsla(${p.hue + 14}, 100%, 88%, ${alpha})`);
          g.addColorStop(0.45, `hsla(${p.hue}, 96%, 58%, ${alpha * 0.8})`);
          g.addColorStop(1, `hsla(${p.hue}, 96%, 50%, 0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad * 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (style === 'vortex') {
        const cx = width / 2;
        const cy = height / 2;
        const implodeT = Math.min(1, progress / 0.52);
        const burstT = progress <= 0.52 ? 0 : (progress - 0.52) / 0.48;
        const implodeEase = easeInOutQuart(implodeT);
        const burstEase = easeOutCubic(burstT);

        const bgAlpha = progress <= 0.52 ? implodeEase * 0.94 : (1 - burstEase) * 0.94;
        const radGrad = ctx.createRadialGradient(cx, cy, 12, cx, cy, maxRadius * 1.1);
        radGrad.addColorStop(0, `rgba(251, 191, 36, ${bgAlpha})`);
        radGrad.addColorStop(0.32, `rgba(222, 88, 51, ${bgAlpha * 0.96})`);
        radGrad.addColorStop(0.75, `rgba(42, 18, 10, ${bgAlpha * 0.98})`);
        radGrad.addColorStop(1, `rgba(18, 10, 8, ${bgAlpha})`);
        ctx.fillStyle = radGrad;
        ctx.fillRect(0, 0, width, height);

        // Peak flash at wipe moment
        const flashDist = Math.abs(progress - 0.5);
        if (flashDist < 0.14) {
          const flashAlpha = (1 - flashDist / 0.14) * 0.55;
          const flashGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxRadius * 0.55);
          flashGrad.addColorStop(0, `rgba(255, 251, 235, ${flashAlpha})`);
          flashGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
          ctx.fillStyle = flashGrad;
          ctx.fillRect(0, 0, width, height);
        }

        // Swirling ember streaks
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const p of particles) {
          const curAngle = p.angle + timeSec * p.angularVel * (1.2 + implodeEase * 2.4);
          const curRad =
            progress <= 0.52
              ? p.radius * (1 - implodeEase * 0.92)
              : p.radius * 0.08 + burstEase * maxRadius * 1.15;
          const x = cx + Math.cos(curAngle) * curRad;
          const y = cy + Math.sin(curAngle) * curRad;
          const alpha = p.alpha * (progress <= 0.52 ? 0.9 : 1 - burstEase);
          if (alpha <= 0.02) continue;

          ctx.beginPath();
          ctx.arc(x, y, p.size * (progress <= 0.52 ? 1.1 : 1.5 - burstEase * 0.8), 0, Math.PI * 2);
          ctx.fillStyle = `hsla(${p.hue + 10}, 100%, 72%, ${alpha})`;
          ctx.fill();
        }
        ctx.restore();
      } else {
        // Ash Dissolve: fast diagonal scorch line sweeping across screen + drifting glowing ash
        const sweepT = Math.min(1, progress / 0.48);
        const fadeT = progress <= 0.48 ? 0 : (progress - 0.48) / 0.52;
        const sweepEase = easeInOutQuart(sweepT);
        const fadeAlpha = 1 - easeOutCubic(fadeT);

        const veilAlpha = progress <= 0.48 ? sweepEase * 0.92 : fadeAlpha * 0.92;
        ctx.fillStyle = `rgba(24, 17, 13, ${veilAlpha})`;
        ctx.fillRect(0, 0, width, height);

        // Glowing scorch edge sweeping across
        if (progress < 0.72) {
          const lineX = (width + height) * (progress / 0.65) - height * 0.4;
          const edgeAlpha = progress < 0.48 ? 0.9 : Math.max(0, 1 - (progress - 0.48) / 0.24);
          const edgeGrad = ctx.createLinearGradient(lineX - 90, 0, lineX + 90, 0);
          edgeGrad.addColorStop(0, 'rgba(222, 88, 51, 0)');
          edgeGrad.addColorStop(0.5, `rgba(251, 146, 60, ${edgeAlpha})`);
          edgeGrad.addColorStop(0.75, `rgba(254, 243, 199, ${edgeAlpha * 0.85})`);
          edgeGrad.addColorStop(1, 'rgba(222, 88, 51, 0)');
          ctx.save();
          ctx.fillStyle = edgeGrad;
          ctx.fillRect(lineX - 90, 0, 180, height);
          ctx.restore();
        }

        // Drifting ash & ember flecks
        for (const p of particles) {
          p.y -= (120 + Math.abs(p.vy) * 0.45) * dt;
          p.x += (65 + p.vx * 0.6) * dt;
          if (p.y < -20) p.y = height + 10;
          if (p.x > width + 20) p.x = -10;
          const alpha = p.alpha * fadeAlpha;
          if (alpha <= 0.02) continue;

          ctx.fillStyle = p.isAsh
            ? `rgba(120, 113, 108, ${alpha * 0.8})`
            : `hsla(${p.hue + 8}, 95%, 64%, ${alpha})`;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, p.size * 1.15, p.size * 0.6, p.phase + timeSec * 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (progress < 1) {
        rafId = window.requestAnimationFrame(frame);
      } else {
        finish();
      }
    };

    rafId = window.requestAnimationFrame(frame);
    const safetyTimer = window.setTimeout(finish, totalDurationMs + 250);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(safetyTimer);
      window.removeEventListener('resize', resize);
    };
  }, [style]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[100] pointer-events-auto select-none flex items-center justify-center overflow-hidden"
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Center Emblem Badge */}
      <div className="omara-burn-badge relative z-10 flex flex-col items-center gap-3 px-7 py-5 rounded-3xl bg-black/45 backdrop-blur-md border border-amber-300/25 shadow-2xl text-white">
        <div
          className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg transition-all duration-300 ${
            phaseLabel === 'clean'
              ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/40 scale-105'
              : 'bg-[#de5833]/30 text-amber-200 ring-1 ring-amber-400/40'
          }`}
        >
          {phaseLabel === 'clean' ? (
            <ShieldCheck className="w-7 h-7" />
          ) : (
            <Flame className="w-7 h-7 animate-pulse" />
          )}
        </div>
        <div className="text-center">
          <div className="font-display text-base font-bold tracking-tight">
            {phaseLabel === 'clean' ? 'Clean Slate' : 'Burning Session…'}
          </div>
          <p className="mt-0.5 text-xs text-amber-100/80">
            {phaseLabel === 'clean'
              ? 'All tabs, cookies & history wiped'
              : `Clearing ${tabCount} ${tabCount === 1 ? 'tab' : 'tabs'}, cookies & caches`}
          </p>
        </div>
      </div>
    </div>
  );
}
