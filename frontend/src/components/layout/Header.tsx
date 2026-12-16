'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '../../providers/AuthProvider';
import { useSocket } from '../../providers/SocketProvider';
import { useSidebar } from '../../providers/SidebarProvider';
import { NotificationBell } from './NotificationBell';
import { ThemeToggle } from './ThemeToggle';
import {
  Menu,
  Search,
  HelpCircle,
  ChevronDown,
  LogOut,
  User,
  ShieldCheck,
  CheckCircle2,
  ExternalLink,
  Keyboard,
} from 'lucide-react';

export function Header() {
  const { user, logout } = useAuth();
  const { isConnected } = useSocket();
  const { toggleMobile } = useSidebar();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const helpRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setIsProfileOpen(false);
      }
      if (helpRef.current && !helpRef.current.contains(e.target as Node)) {
        setIsHelpOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Keyboard shortcut Cmd+K or Ctrl+K to focus search
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const usernameHandle = user?.name
    ? `@${user.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12)}`
    : '@member';

  return (
    <header className="relative h-16 px-4 sm:px-6 flex items-center justify-between shrink-0 z-40 bg-transparent transition-colors duration-200 border-b border-slate-100 dark:border-slate-800/60">
      {/* Left: Mobile trigger & Page Title */}
      <div className="flex items-center gap-3">
        <button
          onClick={toggleMobile}
          className="p-2 rounded-xl text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 md:hidden transition-colors"
          title="Toggle Navigation Menu"
          aria-label="Open sidebar"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2">
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Dashboard
          </h1>
        </div>
      </div>

      {/* Center: Search Bar with ⌘K shortcut */}
      <div className="hidden md:flex items-center flex-1 max-w-md mx-6">
        <div className="relative w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search workspaces & boards..."
            className="w-full bg-[#f8f9fb] dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 rounded-full pl-10 pr-12 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 shadow-2xs transition-all"
          />
          <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-0.5 pointer-events-none">
            <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 text-slate-400 shadow-2xs">
              ⌘K
            </kbd>
          </div>
        </div>
      </div>

      {/* Right: Actions, Theme, Help, Notifications & Profile Pill */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Realtime Socket Live Indicator */}
        <div
          className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
            isConnected
              ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200/60 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-400'
              : 'bg-amber-50 dark:bg-amber-500/10 border-amber-200/60 dark:border-amber-500/20 text-amber-700 dark:text-amber-400'
          }`}
          title={isConnected ? 'WebSocket cluster connected' : 'Connecting to real-time cluster...'}
        >
          <span className="relative flex h-2 w-2">
            {isConnected && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            )}
            <span
              className={`relative inline-flex rounded-full h-2 w-2 ${
                isConnected ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
          </span>
          <span className="hidden xl:inline text-[10px] font-semibold">
            {isConnected ? 'Live Sync' : 'Reconnecting'}
          </span>
        </div>

        {/* Day / Night Theme Toggle */}
        <ThemeToggle />

        {/* Help Circle Button */}
        <div className="relative" ref={helpRef}>
          <button
            onClick={() => setIsHelpOpen(!isHelpOpen)}
            className="h-9 w-9 rounded-full bg-[#f8f9fb] dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shadow-2xs"
            title="Help & Shortcuts"
            aria-label="Help"
          >
            <HelpCircle className="h-4 w-4" />
          </button>

          {isHelpOpen && (
            <div className="absolute right-0 mt-2.5 w-64 max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 shadow-xl p-3.5 z-50 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center gap-2 mb-2 pb-2 border-b border-slate-100 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white">
                <HelpCircle className="h-4 w-4 text-indigo-500" />
                <span>KanbanSync Help</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mb-3">
                Real-time Kanban boards with optimistic concurrency control (OCC) and instant WebSocket synchronization.
              </p>
              <div className="space-y-1 text-xs">
                <div className="flex items-center justify-between p-2 rounded-xl text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Keyboard className="h-3.5 w-3.5 text-slate-400" />
                    <span>Quick Search</span>
                  </span>
                  <kbd className="text-[10px] text-slate-400 font-mono px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">⌘K</kbd>
                </div>
                <Link
                  href="/workspaces"
                  onClick={() => setIsHelpOpen(false)}
                  className="flex items-center justify-between p-2 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <span className="font-medium">All Workspaces</span>
                  <ExternalLink className="h-3 w-3 text-slate-400" />
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Notifications */}
        <NotificationBell />

        {/* Profile Capsule */}
        {user && (
          <div className="relative" ref={profileRef}>
            <button
              onClick={() => setIsProfileOpen(!isProfileOpen)}
              className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-full bg-[#f8f9fb] dark:bg-[#131722] hover:bg-slate-100 dark:hover:bg-slate-800/90 border border-slate-200/80 dark:border-slate-800/80 shadow-2xs transition-all group"
              aria-label="User profile menu"
            >
              <div className="h-7 w-7 rounded-full bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 text-white font-bold text-[11px] flex items-center justify-center overflow-hidden ring-1 ring-white dark:ring-slate-900 shadow-2xs">
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt={user.name} className="h-full w-full object-cover" />
                ) : (
                  <span>{user.name.slice(0, 2).toUpperCase()}</span>
                )}
              </div>
              <div className="text-left hidden sm:block">
                <p className="text-xs font-bold text-slate-900 dark:text-white leading-none">
                  {user.name}
                </p>
                <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight mt-0.5">
                  {usernameHandle}
                </p>
              </div>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200 transition-transform" />
            </button>

            {/* Profile Dropdown */}
            {isProfileOpen && (
              <div className="absolute right-0 mt-2.5 w-56 max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 shadow-2xl p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">{user.name}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{user.email}</p>
                </div>

                <div className="py-1.5">
                  <div className="flex items-center gap-2 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 font-medium">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                    <span>Role: Standard Member</span>
                  </div>
                </div>

                <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                  <button
                    onClick={() => logout()}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
