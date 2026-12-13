'use client';

import React, { useEffect, useState } from 'react';

interface FloatingBackgroundProps {
  className?: string;
  variant?: 'landing' | 'auth';
}

export function FloatingBackground({ className = '', variant = 'landing' }: FloatingBackgroundProps) {
  const [mouseOffset, setMouseOffset] = useState({ x: 0, y: 0 });
  const [canAnimateParallax, setCanAnimateParallax] = useState(false);

  useEffect(() => {
    // Check for reduced motion preference
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isDesktop = window.innerWidth >= 768;

    if (!prefersReducedMotion && isDesktop) {
      setCanAnimateParallax(true);

      const handleMouseMove = (e: MouseEvent) => {
        const { innerWidth, innerHeight } = window;
        const x = (e.clientX - innerWidth / 2) / (innerWidth / 2);
        const y = (e.clientY - innerHeight / 2) / (innerHeight / 2);
        setMouseOffset({ x, y });
      };

      window.addEventListener('mousemove', handleMouseMove, { passive: true });
      return () => window.removeEventListener('mousemove', handleMouseMove);
    }
  }, []);

  const parallaxStyle = canAnimateParallax
    ? {
        transform: `translate3d(${mouseOffset.x * 16}px, ${mouseOffset.y * 16}px, 0)`,
        transition: 'transform 0.5s cubic-bezier(0.2, 0, 0, 1)',
      }
    : undefined;

  const reverseParallaxStyle = canAnimateParallax
    ? {
        transform: `translate3d(${-mouseOffset.x * 22}px, ${-mouseOffset.y * 22}px, 0)`,
        transition: 'transform 0.6s cubic-bezier(0.2, 0, 0, 1)',
      }
    : undefined;

  return (
    <div
      className={`absolute inset-0 overflow-hidden pointer-events-none select-none z-0 ${className}`}
      aria-hidden="true"
    >
      {/* 1. Subtle Architectural Grid Pattern with Radial Falloff */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:44px_44px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_45%,#000_65%,transparent_100%)] opacity-75 dark:opacity-45" />

      {/* 2. Soft Glowing Radiant Gradient Orbs (Day & Night Mode Adaptive) */}
      <div style={parallaxStyle} className="absolute inset-0 will-change-transform">
        {/* Primary Radiant Orb - Top Right (Cyan & Blue Glow) */}
        <div
          className="absolute -top-24 sm:-top-32 -right-20 sm:right-[5%] w-[450px] sm:w-[650px] h-[450px] sm:h-[650px] rounded-full blur-[100px] sm:blur-[140px] opacity-40 dark:opacity-25 bg-gradient-to-br from-blue-400 via-indigo-500 to-cyan-400 dark:from-blue-600 dark:via-indigo-600 dark:to-cyan-500 animate-float-1"
        />

        {/* Secondary Radiant Orb - Center Left (Violet, Purple & Magenta Nebula) */}
        <div
          className="absolute top-[28%] -left-28 sm:left-[2%] w-[400px] sm:w-[580px] h-[400px] sm:h-[580px] rounded-full blur-[90px] sm:blur-[130px] opacity-35 dark:opacity-22 bg-gradient-to-tr from-purple-400 via-indigo-400 to-pink-300 dark:from-purple-700 dark:via-indigo-600 dark:to-fuchsia-600 animate-float-2"
        />

        {/* Tertiary Radiant Orb - Bottom Center / Right (Teal & Emerald Accent) */}
        <div
          className="absolute bottom-10 sm:bottom-20 right-[15%] w-[350px] sm:w-[520px] h-[350px] sm:h-[520px] rounded-full blur-[90px] sm:blur-[120px] opacity-30 dark:opacity-20 bg-gradient-to-tl from-emerald-300 via-teal-400 to-sky-400 dark:from-cyan-700 dark:via-teal-600 dark:to-blue-700 animate-float-3"
        />

        {/* Ambient Spotlight Glow - Centered */}
        <div
          className={`absolute left-1/2 -translate-x-1/2 w-[500px] sm:w-[750px] h-[350px] sm:h-[500px] rounded-full blur-[110px] sm:blur-[150px] opacity-25 dark:opacity-15 bg-gradient-to-b from-blue-300 via-indigo-300 to-purple-300 dark:from-blue-500 dark:via-indigo-600 dark:to-purple-600 pointer-events-none ${
            variant === 'auth' ? 'top-1/2 -translate-y-1/2' : 'top-20'
          }`}
        />
      </div>

      {/* 3. Floating Abstract Geometric Shapes with Glassmorphism */}
      <div style={reverseParallaxStyle} className="absolute inset-0 will-change-transform">
        {/* Floating Glassmorphic Diamond Card (Top Right) */}
        <div className="hidden lg:flex absolute top-28 sm:top-36 right-[10%] sm:right-[12%] w-24 h-24 rounded-2xl bg-white/40 dark:bg-slate-800/40 backdrop-blur-md border border-white/60 dark:border-white/10 shadow-xl shadow-blue-500/5 rotate-12 items-center justify-center animate-drift">
          <div className="w-12 h-1.5 rounded-full bg-blue-500/40 dark:bg-blue-400/50 mb-4" />
          <div className="w-8 h-1 rounded-full bg-indigo-500/30 dark:bg-indigo-400/30" />
        </div>

        {/* Floating Concentric Dashed Ring (Top Left) */}
        <div className="hidden md:block absolute top-36 sm:top-48 left-[6%] sm:left-[8%] w-36 h-36 rounded-full border border-dashed border-blue-400/35 dark:border-blue-500/25 animate-drift opacity-60">
          <div className="absolute inset-3 rounded-full border border-dashed border-indigo-400/25 dark:border-indigo-400/20" />
        </div>

        {/* Floating Mini Kanban Card Mockup (Center Right) */}
        <div className="hidden xl:flex flex-col gap-2 p-3.5 absolute top-[48%] sm:top-[52%] right-[5%] sm:right-[6%] w-44 rounded-2xl bg-white/60 dark:bg-slate-900/60 backdrop-blur-md border border-slate-200/80 dark:border-slate-800/80 shadow-lg shadow-indigo-500/5 -rotate-6 animate-float-2">
          <div className="flex items-center justify-between">
            <span className="w-10 h-2 rounded bg-blue-500/30 dark:bg-blue-400/40" />
            <span className="h-2 w-2 rounded-full bg-emerald-500/70" />
          </div>
          <div className="w-28 h-2 rounded bg-slate-300/60 dark:bg-slate-700/60" />
          <div className="w-20 h-1.5 rounded bg-slate-200 dark:bg-slate-800" />
        </div>

        {/* Floating Technical Plus Coordinate Markers */}
        <span className="hidden sm:inline-block absolute top-[20%] left-[20%] text-slate-400/40 dark:text-slate-600/40 font-mono text-sm select-none animate-particle-2">
          +
        </span>
        <span className="hidden sm:inline-block absolute top-[38%] right-[26%] text-slate-400/30 dark:text-slate-600/30 font-mono text-base select-none animate-particle-3">
          +
        </span>
        <span className="hidden sm:inline-block absolute bottom-[22%] left-[15%] text-slate-400/35 dark:text-slate-600/35 font-mono text-xs select-none animate-particle-1">
          +
        </span>
        <span className="hidden sm:inline-block absolute top-[68%] right-[16%] text-slate-400/30 dark:text-slate-600/30 font-mono text-sm select-none animate-particle-4">
          +
        </span>
      </div>

      {/* 4. Slowly Moving Luminous Floating Particles */}
      <div className="absolute inset-0">
        {/* Particle 1: Electric Blue Speck */}
        <div
          className="absolute top-[18%] left-[18%] w-2 h-2 rounded-full bg-blue-500/60 dark:bg-blue-400/70 blur-[1px] shadow-sm shadow-blue-500 animate-particle-1"
        />

        {/* Particle 2: Indigo Speck */}
        <div
          className="absolute top-[32%] right-[22%] w-1.5 h-1.5 rounded-full bg-indigo-500/70 dark:bg-indigo-400/80 blur-[0.5px] animate-particle-2"
        />

        {/* Particle 3: Purple Nebula Speck */}
        <div
          className="absolute top-[62%] left-[12%] w-2.5 h-2.5 rounded-full bg-purple-500/50 dark:bg-purple-400/60 blur-[1px] animate-particle-3"
        />

        {/* Particle 4: Cyan Glow Speck */}
        <div
          className="absolute top-[78%] right-[32%] w-2 h-2 rounded-full bg-cyan-500/60 dark:bg-cyan-400/70 blur-[1px] animate-particle-4"
        />

        {/* Particle 5: Soft Amber Accent Speck */}
        <div
          className="absolute top-[12%] right-[42%] w-1.5 h-1.5 rounded-full bg-amber-400/60 dark:bg-amber-300/70 blur-[0.5px] animate-particle-2"
        />

        {/* Particle 6: Subtle Sky Blue Speck */}
        <div
          className="absolute top-[48%] left-[34%] w-1 h-1 rounded-full bg-sky-400/70 dark:bg-sky-300/80 animate-particle-1"
        />

        {/* Particle 7: Teal Speck */}
        <div
          className="absolute bottom-[16%] left-[45%] w-2 h-2 rounded-full bg-teal-400/60 dark:bg-teal-300/70 blur-[1px] animate-particle-3"
        />

        {/* Particle 8: Royal Blue Speck */}
        <div
          className="absolute top-[85%] right-[14%] w-1.5 h-1.5 rounded-full bg-blue-600/60 dark:bg-blue-400/70 blur-[0.5px] animate-particle-4"
        />
      </div>
    </div>
  );
}
