'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../providers/AuthProvider';
import { ThemeToggle } from '../components/layout/ThemeToggle';
import { FloatingBackground } from '../components/landing/FloatingBackground';
import {
  LayoutDashboard,
  Users,
  Zap,
  ShieldCheck,
  ArrowRight,
  Sparkles,
} from 'lucide-react';

export default function HomePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && user) {
      router.push('/workspaces');
    }
  }, [user, isLoading, router]);

  return (
    <div className="flex flex-col min-h-screen bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100 transition-colors duration-200 relative overflow-hidden">
      {/* 1. Floating Animated Background (Behind All Interactive Elements) */}
      <FloatingBackground />

      {/* 2. Navbar (Interactive, Elevated) */}
      <header className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-[#090d16]/70 backdrop-blur-md sticky top-0 z-50 transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center shadow-md shadow-blue-500/20">
              <LayoutDashboard className="h-5 w-5 text-white" />
            </div>
            <span className="font-bold text-xl tracking-tight text-slate-900 dark:text-white">
              KanbanSync
            </span>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <ThemeToggle />
            <Link
              href="/login"
              className="text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white px-3 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="px-4 py-2 text-sm font-medium rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-md shadow-blue-500/20 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      {/* 3. Hero Section (Foreground Content) */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-16 sm:py-24 text-center max-w-5xl mx-auto relative z-10">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-semibold uppercase tracking-wider mb-6 shadow-sm backdrop-blur-sm animate-fade-in">
          <Sparkles className="h-3.5 w-3.5 text-blue-500" />
          <span>Next-Generation Real-Time Collaboration</span>
        </div>

        <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-slate-900 dark:text-white max-w-4xl leading-[1.15]">
          Collaborative Project Boards with{' '}
          <span className="bg-gradient-to-r from-blue-600 via-indigo-500 to-purple-600 dark:from-blue-400 dark:via-indigo-300 dark:to-purple-400 bg-clip-text text-transparent">
            Instant Real-Time Sync
          </span>
        </h1>

        <p className="mt-6 text-base sm:text-xl text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
          Sub-millisecond drag-and-drop updates, fractional indexing, multi-user live presence, and optimistic concurrency control designed for high-velocity software teams.
        </p>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
          <Link
            href="/login"
            className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-medium text-base shadow-lg shadow-blue-500/25 flex items-center gap-2 transition-all hover:scale-[1.02] active:scale-[0.98]"
          >
            Launch Kanban Board <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/register"
            className="px-6 py-3.5 rounded-xl border border-slate-300 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 backdrop-blur-md hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-200 font-medium text-base shadow-sm transition-all"
          >
            Create New Account
          </Link>
        </div>

        {/* Board Interactive Preview Banner with Glassmorphism */}
        <div className="mt-16 w-full max-w-4xl p-2 rounded-3xl bg-gradient-to-b from-blue-500/20 via-indigo-500/10 to-transparent border border-slate-200/80 dark:border-slate-800/80 shadow-2xl backdrop-blur-sm">
          <div className="rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md p-6 border border-slate-200/60 dark:border-slate-800/60 text-left shadow-lg">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800/80">
              <div className="flex items-center gap-2.5">
                <div className="flex gap-1.5">
                  <div className="h-3 w-3 rounded-full bg-red-400" />
                  <div className="h-3 w-3 rounded-full bg-amber-400" />
                  <div className="h-3 w-3 rounded-full bg-emerald-400" />
                </div>
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 ml-2">
                  Sprint Execution Board &bull; Live Sync Active
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="flex h-2 w-2 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  WebSocket Connected
                </span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/60">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  <span>To Do</span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">3</span>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs text-xs space-y-1.5">
                  <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">HIGH</span>
                  <p className="font-semibold text-slate-900 dark:text-white">Implement Redis Cache Layer</p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/60">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  <span>In Progress</span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-bold">2</span>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-500/30 dark:border-blue-500/30 shadow-xs text-xs space-y-1.5">
                  <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">MEDIUM</span>
                  <p className="font-semibold text-slate-900 dark:text-white">Fractional Positional Midpoints</p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/60">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  <span>Done</span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 font-bold">5</span>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs text-xs space-y-1.5">
                  <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">DONE</span>
                  <p className="font-semibold text-slate-900 dark:text-white">WebSocket Heartbeat Ping</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Feature Highlights Grid with Glassmorphic Cards */}
        <div className="mt-20 grid grid-cols-1 md:grid-cols-3 gap-6 w-full text-left">
          <div className="p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-slate-900/50 backdrop-blur-md shadow-xs hover:shadow-lg hover:-translate-y-0.5 transition-all">
            <div className="h-11 w-11 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-600 dark:text-blue-400 mb-4">
              <Zap className="h-5 w-5" />
            </div>
            <h3 className="font-bold text-lg text-slate-900 dark:text-white">Fractional Indexing</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Cards move with instantaneous single-row midpoint calculations, completely eliminating expensive bulk order updates across columns.
            </p>
          </div>

          <div className="p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-slate-900/50 backdrop-blur-md shadow-xs hover:shadow-lg hover:-translate-y-0.5 transition-all">
            <div className="h-11 w-11 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-600 dark:text-purple-400 mb-4">
              <Users className="h-5 w-5" />
            </div>
            <h3 className="font-bold text-lg text-slate-900 dark:text-white">Multi-User Presence</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Track active board members in real time with Redis TTL presence heartbeats and live typing notifications during discussions.
            </p>
          </div>

          <div className="p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-slate-900/50 backdrop-blur-md shadow-xs hover:shadow-lg hover:-translate-y-0.5 transition-all">
            <div className="h-11 w-11 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mb-4">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 className="font-bold text-lg text-slate-900 dark:text-white">OCC Concurrency</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Optimistic Concurrency Control with automatic rollback prevents conflicting drops and concurrent overwrites across sessions.
            </p>
          </div>
        </div>
      </main>

      {/* 4. Footer */}
      <footer className="border-t border-slate-200/80 dark:border-slate-900 py-8 text-center text-xs text-slate-500 dark:text-slate-500 bg-white/40 dark:bg-slate-950/40 backdrop-blur-md relative z-10">
        Enterprise Real-Time Kanban Board &copy; 2026. Built with NestJS, Next.js, TypeORM, PostgreSQL, Redis & Socket.IO.
      </footer>
    </div>
  );
}
