'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../lib/api-client';
import { getSocket } from '../../lib/socket';
import { useAuth } from '../../providers/AuthProvider';
import { useSidebar } from '../../providers/SidebarProvider';
import { Workspace } from '../../types/kanban.types';
import {
  LayoutDashboard,
  KanbanSquare,
  Building2,
  Plus,
  X,
  Crown,
  Shield,
  PanelLeftClose,
  PanelLeft,
  ChevronRight,
  LogOut,
  FolderKanban,
  Check,
  BarChart3,
  Bot,
  Workflow,
  FileSpreadsheet,
} from 'lucide-react';

const WORKSPACE_COLORS = [
  'bg-blue-500',
  'bg-indigo-500',
  'bg-purple-500',
  'bg-rose-500',
  'bg-amber-500',
  'bg-emerald-500',
  'bg-cyan-500',
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, logout } = useAuth();
  const { isMobileOpen, closeMobile, isCollapsed, toggleCollapsed } = useSidebar();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [createPending, setCreatePending] = useState(false);

  const { data: workspaces = [] } = useQuery<Workspace[]>({
    queryKey: ['workspaces'],
    queryFn: async () => {
      const res = await apiClient.get<Workspace[]>('/workspaces');
      return res.data;
    },
  });

  // Listen for real-time workspace access updates
  useEffect(() => {
    if (!user?.id) return;
    const socket = getSocket();

    const handleWorkspaceListChange = () => {
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
    };

    socket.on('workspace:member:added' as any, handleWorkspaceListChange);
    socket.on('workspace:member:removed' as any, handleWorkspaceListChange);
    socket.on('workspace:updated' as any, handleWorkspaceListChange);
    socket.on('workspace:deleted' as any, handleWorkspaceListChange);

    return () => {
      socket.off('workspace:member:added' as any, handleWorkspaceListChange);
      socket.off('workspace:member:removed' as any, handleWorkspaceListChange);
      socket.off('workspace:updated' as any, handleWorkspaceListChange);
      socket.off('workspace:deleted' as any, handleWorkspaceListChange);
    };
  }, [user?.id, queryClient]);

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      setCreatePending(true);
      const res = await apiClient.post<Workspace>('/workspaces', { name, description });
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      setIsCreateModalOpen(false);
      setName('');
      setDescription('');
      router.push(`/workspaces/${res.data.slug}`);
    } catch {
      // error handled in form if needed
    } finally {
      setCreatePending(false);
    }
  };

  const isDashboardActive = pathname === '/workspaces';
  const isReportsActive = pathname === '/reports' || pathname.startsWith('/reports/');
  const isAiAssistantActive = pathname === '/ai-assistant' || pathname.startsWith('/ai-assistant/');
  const isAutomationsActive = pathname === '/automations' || pathname.startsWith('/automations/');
  const isProjectSummaryActive =
    pathname === '/project-summary' || pathname.startsWith('/project-summary/');

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between p-3.5 select-none text-white overflow-hidden">
      {/* Top Header & Navigation */}
      <div className="flex flex-col flex-1 overflow-hidden">
        {/* Brand Header */}
        <div className={`flex items-center pb-5 ${isCollapsed ? 'justify-center' : 'justify-between px-1.5'}`}>
          <Link
            href="/workspaces"
            onClick={closeMobile}
            className="flex items-center gap-2.5 group"
            title="KanbanSync"
          >
            <div className="h-9 w-9 rounded-2xl bg-gradient-to-tr from-indigo-500 via-indigo-600 to-purple-600 flex items-center justify-center shadow-md shadow-indigo-900/50 group-hover:scale-105 transition-transform shrink-0">
              <KanbanSquare className="h-5 w-5 text-white" />
            </div>
            {!isCollapsed && (
              <div className="flex flex-col">
                <span className="font-extrabold text-base tracking-tight text-white group-hover:text-slate-200 transition-colors">
                  KanbanSync
                </span>
                <span className="text-[10px] text-slate-400 font-medium -mt-0.5">
                  Real-time Workspace
                </span>
              </div>
            )}
          </Link>

          {/* Desktop Collapse / Mobile Close */}
          <div className="flex items-center">
            <button
              onClick={closeMobile}
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 md:hidden transition-colors"
              aria-label="Close sidebar"
            >
              <X className="h-4 w-4" />
            </button>
            {!isCollapsed && (
              <button
                onClick={toggleCollapsed}
                className="hidden md:flex p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Navigation Groups (Scrollable) */}
        <div className="flex-1 overflow-y-auto space-y-5 pr-1 scrollbar-none custom-scrollbar">
          {/* Group 1: Core Navigation */}
          <div>
            {!isCollapsed && (
              <p className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Overview
              </p>
            )}
            <div className="space-y-1">
              <Link
                href="/workspaces"
                onClick={closeMobile}
                title="Dashboard Overview"
                className={`relative flex items-center ${
                  isCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'
                } rounded-xl text-xs font-semibold transition-all ${
                  isDashboardActive
                    ? 'bg-white/10 text-white shadow-xs ring-1 ring-white/10 before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full before:bg-indigo-400'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <LayoutDashboard className={`h-4 w-4 shrink-0 ${isDashboardActive ? 'text-indigo-400' : 'text-slate-400'}`} />
                {!isCollapsed && <span>Dashboard</span>}
              </Link>

              <Link
                href="/reports"
                onClick={closeMobile}
                title="Reports & Analytics"
                className={`relative flex items-center ${
                  isCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'
                } rounded-xl text-xs font-semibold transition-all ${
                  isReportsActive
                    ? 'bg-white/10 text-white shadow-xs ring-1 ring-white/10 before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full before:bg-indigo-400'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <BarChart3 className={`h-4 w-4 shrink-0 ${isReportsActive ? 'text-indigo-400' : 'text-slate-400'}`} />
                {!isCollapsed && <span>Reports</span>}
              </Link>

              <Link
                href="/ai-assistant"
                onClick={closeMobile}
                title="AI Assistant"
                className={`relative flex items-center ${
                  isCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'
                } rounded-xl text-xs font-semibold transition-all ${
                  isAiAssistantActive
                    ? 'bg-white/10 text-white shadow-xs ring-1 ring-white/10 before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full before:bg-indigo-400'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Bot className={`h-4 w-4 shrink-0 ${isAiAssistantActive ? 'text-indigo-400' : 'text-slate-400'}`} />
                {!isCollapsed && <span>AI Assistant</span>}
              </Link>

              <Link
                href="/automations"
                onClick={closeMobile}
                title="Automations"
                className={`relative flex items-center ${
                  isCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'
                } rounded-xl text-xs font-semibold transition-all ${
                  isAutomationsActive
                    ? 'bg-white/10 text-white shadow-xs ring-1 ring-white/10 before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full before:bg-indigo-400'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Workflow className={`h-4 w-4 shrink-0 ${isAutomationsActive ? 'text-indigo-400' : 'text-slate-400'}`} />
                {!isCollapsed && <span>Automations</span>}
              </Link>

              <Link
                href="/project-summary"
                onClick={closeMobile}
                title="Project Summary"
                className={`relative flex items-center ${
                  isCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'
                } rounded-xl text-xs font-semibold transition-all ${
                  isProjectSummaryActive
                    ? 'bg-white/10 text-white shadow-xs ring-1 ring-white/10 before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full before:bg-indigo-400'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <FileSpreadsheet className={`h-4 w-4 shrink-0 ${isProjectSummaryActive ? 'text-indigo-400' : 'text-slate-400'}`} />
                {!isCollapsed && <span>Project Summary</span>}
              </Link>
            </div>
          </div>

          {/* Group 2: Workspaces */}
          <div>
            {!isCollapsed ? (
              <div className="flex items-center justify-between px-2.5 mb-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Workspaces
                </p>
                <button
                  onClick={() => setIsCreateModalOpen(true)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                  title="Create Workspace"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex justify-center pb-2">
                <button
                  onClick={() => setIsCreateModalOpen(true)}
                  className="h-8 w-8 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white transition-colors"
                  title="Create Workspace"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            )}

            <div className="space-y-1">
              {workspaces.map((ws, idx) => {
                const isActive = pathname === `/workspaces/${ws.slug}` || pathname.startsWith(`/workspaces/${ws.slug}/`);
                const colorBg = WORKSPACE_COLORS[idx % WORKSPACE_COLORS.length];
                const initial = ws.name.slice(0, 1).toUpperCase();
                const isOwner = ws.userRole === 'OWNER';

                return (
                  <Link
                    key={ws.id}
                    href={`/workspaces/${ws.slug}`}
                    onClick={closeMobile}
                    title={`${ws.name} (${ws.userRole || 'Member'})`}
                    className={`relative flex items-center ${
                      isCollapsed ? 'justify-center p-2' : 'justify-between px-3 py-2'
                    } rounded-xl text-xs transition-all ${
                      isActive
                        ? 'bg-white/10 text-white font-semibold shadow-xs ring-1 ring-white/10 before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full before:bg-indigo-400'
                        : 'text-slate-300 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`h-6 w-6 rounded-lg ${colorBg} flex items-center justify-center text-[10px] font-bold text-white shrink-0 shadow-xs ${isActive ? 'ring-2 ring-indigo-400/50 ring-offset-1 ring-offset-[#0c0d12]' : ''}`}
                      >
                        {initial}
                      </div>
                      {!isCollapsed && (
                        <span className="truncate max-w-[120px] font-medium text-xs">
                          {ws.name}
                        </span>
                      )}
                    </div>

                    {!isCollapsed && (
                      <div className="flex items-center shrink-0">
                        {isOwner ? (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            Owner
                          </span>
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
                        )}
                      </div>
                    )}
                  </Link>
                );
              })}

              {workspaces.length === 0 && !isCollapsed && (
                <div className="px-3 py-3 rounded-2xl bg-white/5 text-center border border-white/5">
                  <p className="text-[11px] text-slate-400">No workspaces yet</p>
                  <button
                    onClick={() => setIsCreateModalOpen(true)}
                    className="mt-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-semibold inline-flex items-center gap-1"
                  >
                    <Plus className="h-3 w-3" /> Create one
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Footer Section */}
      <div className="pt-3 border-t border-white/10 shrink-0">
        {isCollapsed ? (
          <div className="flex flex-col items-center gap-2">
            <button
              onClick={toggleCollapsed}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
              title="Expand sidebar"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => logout()}
              className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-xs font-bold text-white shrink-0 overflow-hidden ring-1 ring-white/20">
                {user?.avatarUrl ? (
                  <img src={user.avatarUrl} alt={user.name} className="h-full w-full object-cover" />
                ) : (
                  <span>{user?.name ? user.name.slice(0, 2).toUpperCase() : 'U'}</span>
                )}
              </div>
              <div className="truncate">
                <p className="text-xs font-bold text-white leading-none truncate">{user?.name}</p>
                <p className="text-[10px] text-slate-400 truncate mt-0.5">{user?.email}</p>
              </div>
            </div>

            <button
              onClick={() => logout()}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Quick Create Workspace Modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-[#131722] border border-slate-800 rounded-3xl w-full max-w-sm p-5 shadow-2xl text-white animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center">
                  <Building2 className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-bold">New Workspace</h3>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleQuickCreate} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">
                  Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Core Engineering"
                  className="w-full px-3 py-2 bg-[#0c0d12] border border-slate-800 rounded-xl text-white placeholder-slate-500 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 transition-all"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional team workspace description"
                  className="w-full px-3 py-2 bg-[#0c0d12] border border-slate-800 rounded-xl text-white placeholder-slate-500 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 transition-all"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-3 py-1.5 rounded-xl text-xs text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createPending}
                  className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs shadow-md shadow-indigo-600/25 transition-all disabled:opacity-50"
                >
                  {createPending ? 'Creating...' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Floating Dark Capsule Container */}
      <aside
        className={`hidden md:flex flex-col shrink-0 bg-[#0c0d12] rounded-[28px] sm:rounded-[36px] shadow-lg border border-slate-800/80 transition-all duration-300 ease-in-out ${
          isCollapsed ? 'w-20' : 'w-60 lg:w-64'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden animate-in fade-in duration-150">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={closeMobile} />
          <aside className="fixed inset-y-2 left-2 w-72 bg-[#0c0d12] rounded-[28px] shadow-2xl z-50 border border-slate-800 animate-in slide-in-from-left duration-200 overflow-hidden">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
