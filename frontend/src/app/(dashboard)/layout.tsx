'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../providers/AuthProvider';
import { SidebarProvider } from '../../providers/SidebarProvider';
import { Header } from '../../components/layout/Header';
import { Sidebar } from '../../components/layout/Sidebar';
import { LayoutDashboard } from 'lucide-react';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !user) {
      router.push('/login');
    }
  }, [user, isLoading, router]);

  if (isLoading || !user) {
    return (
      <div className="min-h-screen bg-[#eff1f5] dark:bg-[#07090e] flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 animate-fade-in">
        <div className="relative flex items-center justify-center mb-4">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/25 animate-pulse">
            <LayoutDashboard className="h-6 w-6 text-white" />
          </div>
        </div>
        <p className="text-sm font-semibold tracking-tight text-slate-700 dark:text-slate-300">
          Loading workspace...
        </p>
      </div>
    );
  }

  return (
    <SidebarProvider>
      <div className="flex h-screen overflow-hidden bg-[#eff1f5] dark:bg-[#07090e] p-2 sm:p-3 lg:p-3.5 gap-2.5 sm:gap-3.5 transition-colors duration-200">
        {/* Iconic Floating Dark Capsule Sidebar */}
        <Sidebar />

        {/* Main Application Container with Smooth Rounded Corners */}
        <div className="flex-1 flex flex-col overflow-hidden bg-white dark:bg-[#0e131f] rounded-[28px] sm:rounded-[36px] border border-slate-200/80 dark:border-slate-800/80 shadow-xs transition-colors duration-200">
          <Header />
          <main className="flex-1 overflow-y-auto custom-scrollbar">
            {children}
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
