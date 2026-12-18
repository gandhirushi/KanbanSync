'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../../../lib/api-client';
import { getSocket } from '../../../../lib/socket';
import { useAuth } from '../../../../providers/AuthProvider';
import { Workspace, Board } from '../../../../types/kanban.types';
import { WorkspaceMembersList } from '../../../../components/workspace/WorkspaceMembersList';
import { WorkspaceSettingsModal } from '../../../../components/workspace/WorkspaceSettingsModal';
import { AddMemberModal } from '../../../../components/workspace/AddMemberModal';
import {
  KanbanSquare,
  Plus,
  ArrowRight,
  Users,
  Shield,
  Crown,
  Settings,
  UserPlus,
  FolderKanban,
  X,
  AlertCircle,
  Building2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Workflow,
} from 'lucide-react';

export default function WorkspaceDetailPage() {
  const params = useParams();
  const router = useRouter();
  const slug = params.workspaceSlug as string;
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [isBoardModalOpen, setIsBoardModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
  const [boardTitle, setBoardTitle] = useState('');
  const [boardDescription, setBoardDescription] = useState('');

  const { data: workspace, isLoading: isWsLoading } = useQuery<Workspace>({
    queryKey: ['workspace', slug],
    queryFn: async () => {
      const res = await apiClient.get<Workspace>(`/workspaces/${slug}`);
      return res.data;
    },
  });

  const { data: boards = (workspace?.boards || []), isLoading: isBoardsLoading } = useQuery<Board[]>({
    queryKey: ['boards', workspace?.id],
    enabled: !!workspace?.id && !workspace?.boards,
    initialData: workspace?.boards,
    queryFn: async () => {
      const res = await apiClient.get<Board[]>(`/boards?workspaceId=${workspace!.id}`);
      return res.data;
    },
  });

  // Socket.IO real-time synchronization
  useEffect(() => {
    if (!workspace?.id) return;
    const socket = getSocket();
    socket.emit('workspace:join' as any, { workspaceId: workspace.id });

    const handleMemberChange = () => {
      queryClient.invalidateQueries({ queryKey: ['workspace', slug] });
      queryClient.invalidateQueries({ queryKey: ['workspace-members', workspace.id] });
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
    };

    const handleWorkspaceUpdated = () => {
      queryClient.invalidateQueries({ queryKey: ['workspace', slug] });
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
    };

    const handleWorkspaceDeleted = () => {
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      router.push('/workspaces');
    };

    socket.on('workspace:member:added' as any, handleMemberChange);
    socket.on('workspace:member:removed' as any, handleMemberChange);
    socket.on('workspace:member:updated' as any, handleMemberChange);
    socket.on('workspace:updated' as any, handleWorkspaceUpdated);
    socket.on('workspace:deleted' as any, handleWorkspaceDeleted);

    return () => {
      socket.emit('workspace:leave' as any, { workspaceId: workspace.id });
      socket.off('workspace:member:added' as any, handleMemberChange);
      socket.off('workspace:member:removed' as any, handleMemberChange);
      socket.off('workspace:member:updated' as any, handleMemberChange);
      socket.off('workspace:updated' as any, handleWorkspaceUpdated);
      socket.off('workspace:deleted' as any, handleWorkspaceDeleted);
    };
  }, [workspace?.id, slug, queryClient, router]);

  const createBoardMutation = useMutation({
    mutationFn: async (data: { title: string; description?: string; workspaceId: string }) => {
      const res = await apiClient.post<Board>('/boards', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['boards', workspace?.id] });
      queryClient.invalidateQueries({ queryKey: ['workspace', slug] });
      setIsBoardModalOpen(false);
      setBoardTitle('');
      setBoardDescription('');
    },
  });

  const handleCreateBoard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!boardTitle.trim() || !workspace) return;
    createBoardMutation.mutate({
      title: boardTitle,
      description: boardDescription,
      workspaceId: workspace.id,
    });
  };

  if (isWsLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-slate-500 dark:text-slate-400">
        <div className="h-10 w-10 skeleton rounded-2xl mb-3" />
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Loading workspace details...</p>
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 text-sm p-8 text-center animate-fade-in">
        <Building2 className="h-12 w-12 text-slate-300 dark:text-slate-700 mb-3" />
        <h3 className="text-base font-bold text-slate-800 dark:text-white">Workspace not found</h3>
        <p className="text-xs text-slate-500 mt-1 max-w-sm">
          This workspace may not exist or you do not have permission to access it.
        </p>
        <Link
          href="/workspaces"
          className="mt-4 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm shadow-indigo-600/20 transition-all hover:scale-[1.02]"
        >
          <ChevronLeft className="h-4 w-4" /> Back to Workspaces
        </Link>
      </div>
    );
  }

  const currentUserId = user?.id || '';
  const isOwner = workspace.ownerId === currentUserId;
  const currentMember = workspace.members?.find((m) => m.userId === currentUserId);
  const isAdmin = currentMember?.role === 'ADMIN';
  const canManage = isOwner || isAdmin;

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full space-y-6 animate-fade-in custom-scrollbar">
      {/* Top Breadcrumb Navigation */}
      <div className="flex items-center gap-2 text-xs">
        <Link
          href="/workspaces"
          className="flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white font-medium transition-colors"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>Workspaces</span>
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400 dark:text-slate-600 shrink-0" />
        <span className="font-semibold text-slate-900 dark:text-white truncate max-w-[200px]">
          {workspace.name}
        </span>
      </div>

      {/* Workspace Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-200/80 dark:border-slate-800/80">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {workspace.name}
            </h1>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20">
              {workspace.slug}
            </span>
            {isOwner && (
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 flex items-center gap-1">
                <Crown className="h-3 w-3" /> Owner
              </span>
            )}
            {!isOwner && isAdmin && (
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30 flex items-center gap-1">
                <Shield className="h-3 w-3" /> Admin
              </span>
            )}
          </div>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
            {workspace.description || 'Collaborative team workspace with real-time Kanban boards.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto shrink-0">
          {isOwner && (
            <Link
              href={`/workspaces/${workspace.slug}/automations`}
              className="px-3.5 py-2 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/80 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-semibold text-xs flex items-center gap-1.5 shadow-2xs transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <Workflow className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Manage Automations</span>
            </Link>
          )}

          {canManage && (
            <>
              <button
                onClick={() => setIsAddMemberOpen(true)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131722] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs flex items-center gap-1.5 shadow-2xs transition-all hover:scale-[1.02] active:scale-[0.98]"
              >
                <UserPlus className="h-3.5 w-3.5 text-indigo-500" />
                <span>Add Members</span>
              </button>
              <button
                onClick={() => setIsSettingsOpen(true)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131722] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-semibold text-xs flex items-center gap-1.5 shadow-2xs transition-all hover:scale-[1.02] active:scale-[0.98]"
              >
                <Settings className="h-3.5 w-3.5 text-slate-400" />
                <span>Settings</span>
              </button>
            </>
          )}

          <button
            onClick={() => setIsBoardModalOpen(true)}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs shadow-sm shadow-indigo-600/20 flex items-center gap-1.5 transition-all hover:scale-[1.02] active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            <span>Create Board</span>
          </button>
        </div>
      </div>

      {/* Workspace Quick Summary Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-white dark:bg-[#131722] border border-slate-200/80 dark:border-slate-800/80 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="flex -space-x-2 overflow-hidden">
            {workspace.members?.slice(0, 6).map((m) => (
              <div
                key={m.id}
                className="inline-block h-8 w-8 rounded-full ring-2 ring-white dark:ring-[#131722] bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center overflow-hidden text-[10px] font-bold text-white shadow-2xs"
                title={`${m.user.name} (${m.role})`}
              >
                {m.user.avatarUrl ? (
                  <img
                    src={m.user.avatarUrl}
                    alt={m.user.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  m.user.name.slice(0, 2).toUpperCase()
                )}
              </div>
            ))}
            {(workspace.members?.length || 0) > 6 && (
              <div className="inline-block h-8 w-8 rounded-full ring-2 ring-white dark:ring-[#131722] bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-[10px] font-bold text-slate-600 dark:text-slate-300 shadow-2xs">
                +{workspace.members!.length - 6}
              </div>
            )}
          </div>
          <div className="text-xs">
            <span className="font-bold text-slate-900 dark:text-slate-100">
              {workspace.members?.length || 0} team member
              {workspace.members?.length === 1 ? '' : 's'}
            </span>
            <span className="text-slate-400 dark:text-slate-500 ml-2 hidden sm:inline">
              Owner: <span className="text-amber-600 dark:text-amber-400 font-semibold">{workspace.owner?.name}</span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5 font-medium">
            <FolderKanban className="h-4 w-4 text-indigo-500" />
            <span className="font-bold text-slate-900 dark:text-white">{boards.length}</span> Boards
          </div>
          <div className="flex items-center gap-1.5 font-medium">
            <Shield className="h-4 w-4 text-emerald-500" />
            <span>RBAC Protected</span>
          </div>
        </div>
      </div>

      {/* Boards Section */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
              Kanban Boards
            </h2>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold border border-slate-200 dark:border-slate-700">
              {boards.length}
            </span>
          </div>
        </div>

        {isBoardsLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-44 rounded-2xl sm:rounded-3xl skeleton" />
            ))}
          </div>
        ) : boards.length === 0 ? (
          <div className="p-10 sm:p-14 text-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-3xl bg-white/60 dark:bg-[#131722]/50 backdrop-blur-sm shadow-xs">
            <div className="h-14 w-14 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-500/20 flex items-center justify-center mx-auto mb-3.5">
              <KanbanSquare className="h-7 w-7" />
            </div>
            <p className="text-base font-bold text-slate-900 dark:text-white">No Kanban boards created yet</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto leading-relaxed">
              Get started by creating your first board with starter columns.
            </p>
            <button
              onClick={() => setIsBoardModalOpen(true)}
              className="mt-5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs inline-flex items-center gap-2 shadow-sm shadow-indigo-600/20 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" /> Create First Board
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {boards.map((b) => (
              <Link
                key={b.id}
                href={`/boards/${b.id}`}
                className="group p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#131722] hover:border-indigo-500/40 dark:hover:border-indigo-500/40 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="h-11 w-11 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/60 dark:border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400 group-hover:scale-105 transition-transform shadow-2xs">
                      <KanbanSquare className="h-5 w-5" />
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      Live Sync
                    </span>
                  </div>

                  <h3 className="font-bold text-base text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors tracking-tight">
                    {b.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {b.description || 'Real-time collaborative Kanban board'}
                  </p>
                </div>

                <div className="mt-6 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 group-hover:text-slate-800 dark:group-hover:text-slate-200">
                  <span className="font-semibold text-xs flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 text-indigo-500" />
                    <span>Open live board</span>
                  </span>
                  <div className="h-7 w-7 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60 flex items-center justify-center text-slate-600 dark:text-slate-300 group-hover:bg-indigo-600 group-hover:text-white group-hover:border-transparent transition-all shadow-2xs">
                    <ArrowRight className="h-3.5 w-3.5 transform group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Team Member Management Section */}
      <div className="pt-4">
        <WorkspaceMembersList
          workspaceId={workspace.id}
          workspaceSlug={workspace.slug}
          workspaceName={workspace.name}
          currentUserId={currentUserId}
          isOwner={isOwner}
          isAdmin={isAdmin}
        />
      </div>

      {/* Create Board Modal */}
      {isBoardModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-md p-6 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-500/20 flex items-center justify-center">
                  <KanbanSquare className="h-4 w-4" />
                </div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Create New Kanban Board</h2>
              </div>
              <button
                onClick={() => setIsBoardModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Initializes default starter columns (Backlog, To Do, In Progress, Done).
            </p>

            <form onSubmit={handleCreateBoard} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-700 dark:text-slate-300 mb-1.5">
                  Board Title
                </label>
                <input
                  type="text"
                  required
                  value={boardTitle}
                  onChange={(e) => setBoardTitle(e.target.value)}
                  placeholder="e.g. Q4 Sprint Deliverables"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0c0d12] border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-700 dark:text-slate-300 mb-1.5">
                  Description (Optional)
                </label>
                <textarea
                  rows={3}
                  value={boardDescription}
                  onChange={(e) => setBoardDescription(e.target.value)}
                  placeholder="Goals and scope for this board"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0c0d12] border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsBoardModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createBoardMutation.isPending}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs shadow-md shadow-indigo-600/20 flex items-center gap-1.5 transition-all disabled:opacity-50 hover:scale-[1.02] active:scale-[0.98]"
                >
                  {createBoardMutation.isPending ? 'Creating...' : 'Create Board'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Members / Send Invitation Modal */}
      {isAddMemberOpen && (
        <AddMemberModal
          isOpen={isAddMemberOpen}
          workspaceId={workspace.id}
          workspaceSlug={workspace.slug}
          workspaceName={workspace.name}
          isOwner={isOwner}
          onClose={() => setIsAddMemberOpen(false)}
        />
      )}

      {/* Workspace Settings Modal */}
      {isSettingsOpen && (
        <WorkspaceSettingsModal
          isOpen={isSettingsOpen}
          workspace={workspace}
          currentUserId={currentUserId}
          isOwner={isOwner}
          isAdmin={isAdmin}
          onClose={() => setIsSettingsOpen(false)}
        />
      )}
    </div>
  );
}
