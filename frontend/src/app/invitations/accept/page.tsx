'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '../../../providers/AuthProvider';
import { ThemeToggle } from '../../../components/layout/ThemeToggle';
import { FloatingBackground } from '../../../components/landing/FloatingBackground';
import {
  useInvitationPreviewQuery,
  useAcceptWorkspaceInvitationMutation,
} from '../../../hooks/useWorkspaceInvitations';
import { AcceptWorkspaceInvitationResponse } from '../../../types/kanban.types';
import {
  LayoutDashboard,
  Mail,
  Building2,
  Shield,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  LogIn,
  UserPlus,
  LogOut,
  Clock,
  XCircle,
} from 'lucide-react';

function formatRoleLabel(role: string): string {
  switch (role) {
    case 'ADMIN':
      return 'Admin';
    case 'VIEWER':
      return 'Viewer';
    case 'OWNER':
      return 'Owner';
    case 'MEMBER':
    default:
      return 'Member';
  }
}

function AcceptInvitationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token')?.trim() || '';
  const { user, isLoading: isAuthLoading, logout } = useAuth();

  const {
    data: preview,
    isLoading: isPreviewLoading,
    error: previewError,
  } = useInvitationPreviewQuery(token || null);

  const acceptMutation = useAcceptWorkspaceInvitationMutation();
  const attemptedTokenRef = useRef<string | null>(null);
  const [acceptedResult, setAcceptedResult] =
    useState<AcceptWorkspaceInvitationResponse | null>(null);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  const emailMatches =
    !!user &&
    !!preview &&
    user.email.trim().toLowerCase() ===
      preview.invitedEmail.trim().toLowerCase();

  // Persist pending token while unauthenticated so auth flow returns cleanly
  useEffect(() => {
    if (typeof window === 'undefined' || !token) return;
    if (!user && preview?.isValid) {
      sessionStorage.setItem('pending_invitation_token', token);
    }
  }, [token, user, preview?.isValid]);

  // Automatically accept invitation once user is authenticated with matching email
  useEffect(() => {
    if (
      isAuthLoading ||
      !user ||
      !preview ||
      !preview.isValid ||
      !emailMatches ||
      !token ||
      attemptedTokenRef.current === token
    ) {
      return;
    }

    attemptedTokenRef.current = token;
    setAcceptError(null);

    acceptMutation
      .mutateAsync(token)
      .then((res) => {
        if (typeof window !== 'undefined') {
          sessionStorage.removeItem('pending_invitation_token');
        }
        setAcceptedResult(res);
        setTimeout(() => {
          router.replace(`/workspaces/${res.workspace.slug}`);
        }, 1200);
      })
      .catch((err: any) => {
        const apiMsg = err?.response?.data?.message;
        setAcceptError(
          Array.isArray(apiMsg)
            ? apiMsg.join(', ')
            : apiMsg || 'Unable to accept workspace invitation.',
        );
      });
  }, [
    isAuthLoading,
    user,
    preview,
    emailMatches,
    token,
    acceptMutation,
    router,
  ]);

  const currentAcceptPath = `/invitations/accept?token=${encodeURIComponent(token)}`;
  const loginHref = `/login?redirect=${encodeURIComponent(currentAcceptPath)}${
    preview?.invitedEmail
      ? `&email=${encodeURIComponent(preview.invitedEmail)}`
      : ''
  }`;
  const registerHref = `/register?redirect=${encodeURIComponent(currentAcceptPath)}${
    preview?.invitedEmail
      ? `&email=${encodeURIComponent(preview.invitedEmail)}`
      : ''
  }`;

  const handleSwitchAccount = async () => {
    if (typeof window !== 'undefined' && token) {
      sessionStorage.setItem('pending_invitation_token', token);
    }
    await logout(loginHref);
  };

  const previewErrorMessage =
    (previewError as any)?.response?.data?.message ||
    (!token ? 'Invitation token is missing from the link.' : null);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090d16] flex flex-col justify-center py-12 sm:px-6 lg:px-8 relative overflow-hidden transition-colors duration-200">
      <FloatingBackground variant="auth" />

      <div className="absolute top-6 right-6 z-20">
        <ThemeToggle className="backdrop-blur-md bg-white/70 dark:bg-slate-800/70 shadow-sm" />
      </div>

      {/* Brand */}
      <div className="sm:mx-auto sm:w-full sm:max-w-lg text-center relative z-10 px-4">
        <Link href="/" className="inline-flex items-center gap-3 group">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/25 group-hover:scale-105 transition-all duration-200">
            <LayoutDashboard className="h-6 w-6 text-white" />
          </div>
          <span className="font-extrabold text-2xl tracking-tight text-slate-900 dark:text-white">
            KanbanSync
          </span>
        </Link>
      </div>

      {/* Main Card */}
      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-lg px-4 sm:px-0 relative z-10">
        <div className="bg-white/85 dark:bg-slate-900/85 border border-slate-200/90 dark:border-white/10 p-6 sm:p-8 shadow-2xl shadow-blue-500/5 dark:shadow-black/50 rounded-3xl backdrop-blur-2xl">
          {/* 1. Missing or invalid token / preview error */}
          {!token || previewErrorMessage ? (
            <div className="text-center space-y-4">
              <div className="h-12 w-12 rounded-2xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20 flex items-center justify-center mx-auto">
                <AlertCircle className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  Invalid Invitation Link
                </h1>
                <p className="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {previewErrorMessage ||
                    'This invitation link is invalid or no longer available.'}
                </p>
              </div>
              <div className="pt-2 flex flex-wrap justify-center gap-3">
                <Link
                  href={user ? '/workspaces' : '/login'}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-md shadow-indigo-600/20"
                >
                  <span>{user ? 'Go to Workspaces' : 'Go to Sign In'}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : isPreviewLoading || isAuthLoading ? (
            <div className="py-10 text-center space-y-3">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-500 mx-auto" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Validating workspace invitation...
              </p>
            </div>
          ) : preview && !preview.isValid ? (
            /* 2. Expired / Accepted / Revoked invitation */
            <div className="text-center space-y-4">
              <div
                className={`h-12 w-12 rounded-2xl border flex items-center justify-center mx-auto ${
                  preview.status === 'ACCEPTED'
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                    : preview.status === 'EXPIRED'
                    ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-500/20'
                    : 'bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/20'
                }`}
              >
                {preview.status === 'ACCEPTED' ? (
                  <CheckCircle2 className="h-6 w-6" />
                ) : preview.status === 'EXPIRED' ? (
                  <Clock className="h-6 w-6" />
                ) : (
                  <XCircle className="h-6 w-6" />
                )}
              </div>

              <div>
                <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  {preview.status === 'ACCEPTED'
                    ? 'Invitation Already Accepted'
                    : preview.status === 'EXPIRED'
                    ? 'Invitation Expired'
                    : 'Invitation Revoked'}
                </h1>
                <p className="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {preview.status === 'ACCEPTED'
                    ? `This invitation to "${preview.workspaceName}" has already been accepted.`
                    : preview.status === 'EXPIRED'
                    ? `This invitation to "${preview.workspaceName}" expired after 7 days. Ask a workspace owner or admin to resend it.`
                    : `This invitation to "${preview.workspaceName}" was revoked by a workspace administrator.`}
                </p>
              </div>

              <div className="pt-2 flex flex-wrap justify-center gap-3">
                {preview.status === 'ACCEPTED' && user ? (
                  <Link
                    href={`/workspaces/${preview.workspaceSlug}`}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-md shadow-indigo-600/20"
                  >
                    <span>Open {preview.workspaceName}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                ) : (
                  <Link
                    href={user ? '/workspaces' : '/login'}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-md shadow-indigo-600/20"
                  >
                    <span>{user ? 'Go to Workspaces' : 'Sign In'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </div>
          ) : preview && acceptedResult ? (
            /* 3. Successfully accepted */
            <div className="text-center space-y-4">
              <div className="h-12 w-12 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20 flex items-center justify-center mx-auto">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  {acceptedResult.alreadyMember
                    ? `Already a Member of ${acceptedResult.workspace.name}`
                    : `Welcome to ${acceptedResult.workspace.name}!`}
                </h1>
                <p className="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {acceptedResult.message} Redirecting you to the workspace...
                </p>
              </div>
              <div className="pt-2">
                <Link
                  href={`/workspaces/${acceptedResult.workspace.slug}`}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-md shadow-indigo-600/20"
                >
                  <span>Go to Workspace</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : preview ? (
            /* 4. Valid Pending Invitation */
            <div className="space-y-5">
              <div className="text-center">
                <div className="h-12 w-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200/70 dark:border-indigo-500/20 flex items-center justify-center mx-auto mb-3">
                  <Mail className="h-6 w-6" />
                </div>
                <h1 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Workspace Invitation
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {preview.inviter?.name || 'A team member'}
                  </span>{' '}
                  invited you to join{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {preview.workspaceName}
                  </span>
                  .
                </p>
              </div>

              {/* Invitation Details Box */}
              <div className="rounded-2xl bg-slate-50 dark:bg-[#0c0d12] border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-indigo-500" />
                    Workspace
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {preview.workspaceName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5 text-indigo-500" />
                    Assigned Role
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-bold text-[11px]">
                    {formatRoleLabel(preview.role)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-indigo-500" />
                    Invited Email
                  </span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 break-all">
                    {preview.invitedEmail}
                  </span>
                </div>
              </div>

              {preview.personalMessage && (
                <div className="rounded-2xl bg-indigo-50/70 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-500/20 p-3.5 text-xs text-slate-700 dark:text-slate-200 italic">
                  &ldquo;{preview.personalMessage}&rdquo;
                </div>
              )}

              {acceptError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{acceptError}</span>
                </div>
              )}

              {/* Action based on authentication state */}
              {!user ? (
                <div className="space-y-3 pt-1">
                  <p className="text-xs text-center text-slate-500 dark:text-slate-400">
                    Sign in or create an account with{' '}
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {preview.invitedEmail}
                    </span>{' '}
                    to accept this invitation automatically.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Link
                      href={loginHref}
                      className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-md shadow-indigo-600/20 transition-all"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>Sign In to Accept</span>
                    </Link>
                    <Link
                      href={registerHref}
                      className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c0d12] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
                    >
                      <UserPlus className="h-3.5 w-3.5 text-indigo-500" />
                      <span>Create Account</span>
                    </Link>
                  </div>
                </div>
              ) : !emailMatches ? (
                <div className="space-y-3 pt-1">
                  <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-800 dark:text-amber-200 text-xs space-y-1">
                    <p className="font-bold">Signed in with a different email</p>
                    <p>
                      You are currently signed in as{' '}
                      <span className="font-semibold">{user.email}</span>, but
                      this invitation was sent to{' '}
                      <span className="font-semibold">
                        {preview.invitedEmail}
                      </span>
                      .
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href="/workspaces"
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Back to Workspaces
                    </Link>
                    <button
                      type="button"
                      onClick={handleSwitchAccount}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-md shadow-indigo-600/20"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Switch Account</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-3 text-center space-y-2">
                  {acceptMutation.isPending ? (
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Joining {preview.workspaceName}...</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        attemptedTokenRef.current = null;
                        setAcceptError(null);
                        acceptMutation.mutateAsync(token).then((res) => {
                          setAcceptedResult(res);
                          router.replace(`/workspaces/${res.workspace.slug}`);
                        });
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-md shadow-indigo-600/20"
                    >
                      <span>Accept &amp; Join Workspace</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function AcceptInvitationPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 dark:bg-[#090d16] flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
        </div>
      }
    >
      <AcceptInvitationContent />
    </Suspense>
  );
}
