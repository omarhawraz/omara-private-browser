import React, { useEffect, useRef, useState } from 'react';
import { Flame, ShieldCheck } from 'lucide-react';

interface BurnOverlayProps {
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
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
}

function easeInOutQuart(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 8 * c * c * c * c : 1 - Math.pow(-2 * c + 2, 4) / 2;
}

/**
 * Omara Signature Burn Animation:
 * 1) Scorch & heat-shimmer flash sweeps upward from bottom edge
 * 2) Multi-layered 60fps volumetric flame wall + glowing embers engulf viewport
 * 3) At peak flame (~50%), session data/tabs/cookies wipe seamlessly behind the fire
 * 4) Flame curtain dissolves cleanly into fading embers, revealing a spotless Home tab
 */
export default function BurnOverlay({ tabCount, onPeakWipe, onComplete }: BurnOverlayProps) {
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
      const t2 = window.setTimeout(finish, 320);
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

    const totalDurationMs = 1320;
    const wipePoint = 0.5;
    const startTime = performance.now();

    const particles: EmberParticle[] = Array.from({ length: 110 }, () => ({
      x: Math.random() * width,
      y: height + Math.random() * height * 0.35,
      vx: (Math.random() - 0.5) * 95,
      vy: -(260 + Math.random() * 460),
      size: 1.8 + Math.random() * 4.5,
      alpha: 0.65 + Math.random() * 0.35,
      hue: 14 + Math.random() * 34,
      phase: Math.random() * Math.PI * 2,
    }));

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
      ctx.moveTo(0, height + 24);
      const step = Math.max(14, Math.floor(width / 48));
      for (let x = 0; x <= width + step; x += step) {
        const wave1 = Math.sin(x * freq + timeSec * speed) * amp;
        const wave2 = Math.cos(x * freq * 1.95 - timeSec * speed * 1.4) * (amp * 0.5);
        const wave3 = Math.sin(x * freq * 0.55 + timeSec * speed * 0.72) * (amp * 0.35);
        ctx.lineTo(x, baseY + wave1 + wave2 + wave3);
      }
      ctx.lineTo(width + 24, height + 24);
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

      const riseT = Math.min(1, progress / 0.5);
      const fadeT = progress <= 0.5 ? 0 : (progress - 0.5) / 0.5;
      const riseEase = easeInOutQuart(riseT);
      const fadeAlpha = 1 - easeOutCubic(fadeT);

      // 1. Warm scorch vignette + heat atmosphere
      const glowAlpha = progress <= 0.5 ? Math.min(0.95, riseEase * 1.15) : 0.95 * fadeAlpha;
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, `rgba(22, 10, 6, ${glowAlpha * 0.92})`);
      bgGrad.addColorStop(0.52, `rgba(128, 34, 12, ${glowAlpha * 0.96})`);
      bgGrad.addColorStop(1, `rgba(222, 88, 51, ${glowAlpha})`);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      const liftOffset = fadeT > 0 ? easeOutCubic(fadeT) * height * 1.02 : 0;
      const primaryTopY = height * (1.06 - riseEase * 1.32) - liftOffset;

      // 2. Three layered volumetric flame tongues
      drawFlameWave(
        primaryTopY - 38,
        46,
        0.008,
        7.0,
        timeSec,
        'rgba(222, 88, 51, 0.96)',
        'rgba(184, 52, 22, 0.98)',
        'rgba(44, 14, 8, 1)',
        fadeAlpha
      );
      drawFlameWave(
        primaryTopY + 24,
        38,
        0.0115,
        8.8,
        timeSec + 0.7,
        'rgba(245, 158, 11, 0.94)',
        'rgba(222, 88, 51, 0.96)',
        'rgba(116, 30, 10, 0.98)',
        fadeAlpha * 0.95
      );
      drawFlameWave(
        primaryTopY + 108,
        28,
        0.0155,
        10.6,
        timeSec + 1.4,
        'rgba(254, 243, 199, 0.88)',
        'rgba(251, 191, 36, 0.9)',
        'rgba(217, 119, 6, 0.92)',
        fadeAlpha * 0.85
      );

      // 3. Peak flash right at session wipe moment
      const flashDist = Math.abs(progress - 0.5);
      if (flashDist < 0.12) {
        const flashAlpha = (1 - flashDist / 0.12) * 0.34;
        const rad = ctx.createRadialGradient(
          width / 2,
          height / 2,
          20,
          width / 2,
          height / 2,
          Math.hypot(width, height) * 0.52
        );
        rad.addColorStop(0, `rgba(255, 251, 235, ${flashAlpha})`);
        rad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = rad;
        ctx.fillRect(0, 0, width, height);
      }

      // 4. Floating glowing sparks & embers
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const p of particles) {
        p.y += p.vy * dt * (1 + riseEase * 0.48);
        p.x += (p.vx + Math.sin(timeSec * 5.2 + p.phase) * 58) * dt;
        if (p.y < -30 && progress < 0.62) {
          p.y = height + Math.random() * 40;
          p.x = Math.random() * width;
        }
        const flicker = 0.65 + 0.35 * Math.sin(timeSec * 14 + p.phase);
        const alpha = p.alpha * flicker * (progress > 0.62 ? fadeAlpha * 1.2 : 1);
        if (alpha <= 0.02) continue;

        const rad = p.size * (1.2 + flicker * 0.5);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad * 2.5);
        g.addColorStop(0, `hsla(${p.hue + 14}, 100%, 90%, ${alpha})`);
        g.addColorStop(0.45, `hsla(${p.hue}, 96%, 58%, ${alpha * 0.82})`);
        g.addColorStop(1, `hsla(${p.hue}, 96%, 50%, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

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
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[100] pointer-events-auto select-none flex items-center justify-center overflow-hidden"
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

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
