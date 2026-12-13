import React from 'react';
import { MentionedUser } from '../types/kanban.types';

export interface MentionUser {
  id: string;
  name: string;
  email?: string;
  avatarUrl?: string | null;
}

/**
 * Strips legacy appended ID suffixes (e.g. "rushi-6adRff" -> "rushi")
 * so only the user's actual display name is visible.
 */
export function cleanMentionName(name: string): string {
  if (!name) return '';
  // Remove suffix like -6adRff or -uuid or -abc123
  return name.replace(/-[a-zA-Z0-9]{4,}$/, '').trim() || name.trim();
}

/**
 * Tiptap Mention Extension Configuration
 *
 * Separates the internal mention identifier (`userId` / `id`) from the visible
 * display text (`label` / `name`), ensuring mentions display cleanly as `@name`
 * (e.g., `@rushi`) without displaying IDs.
 */
export const tiptapMentionConfig = {
  name: 'mention',
  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-id'),
        renderHTML: (attributes: { id?: string }) => {
          if (!attributes.id) return {};
          return { 'data-id': attributes.id };
        },
      },
      label: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-label'),
        renderHTML: (attributes: { label?: string }) => {
          if (!attributes.label) return {};
          return { 'data-label': attributes.label };
        },
      },
    };
  },
  renderText({
    options,
    node,
  }: {
    options: { suggestion: { char: string } };
    node: { attrs: { id: string; label?: string; name?: string } };
  }) {
    const rawLabel = node.attrs.label || node.attrs.name || node.attrs.id || '';
    const displayName = cleanMentionName(rawLabel);
    return `${options.suggestion.char}${displayName}`;
  },
  renderHTML({
    options,
    node,
  }: {
    options: { suggestion: { char: string } };
    node: { attrs: { id: string; label?: string; name?: string } };
  }) {
    const rawLabel = node.attrs.label || node.attrs.name || node.attrs.id || '';
    const displayName = cleanMentionName(rawLabel);
    return [
      'span',
      {
        'data-type': 'mention',
        'data-id': node.attrs.id,
        'data-label': displayName,
        class:
          'inline-flex items-center gap-0.5 px-1.5 py-0.5 mx-0.5 rounded-md font-semibold text-[11px] bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/30 transition-all hover:bg-indigo-100 dark:hover:bg-indigo-500/25 cursor-default select-none shadow-2xs',
      },
      `${options.suggestion.char}${displayName}`,
    ];
  },
};

/**
 * Robust parser & renderer for comment text:
 * - Displays mentions as `@name` (e.g. `@rushi`), never showing internal IDs
 * - Resolves mentioned user IDs to their latest display names from `mentionedUsers` / `availableMembers`
 * - Renders canonical `@<userId>` and legacy `@[Name](userId)` / `@Name-id` tokens cleanly
 * - Renders URLs as clickable links
 * - Safely handles plain text and multiple mentions in the same comment
 */
export function renderCommentContent(
  content: string,
  mentionedUsers?: MentionedUser[],
  availableMembers?: MentionUser[],
): React.ReactNode {
  if (!content) return null;

  // Build lookup maps for fast resolution of user details
  const userById = new Map<string, MentionUser>();
  const userByName = new Map<string, MentionUser>();
  const allKnownNames: string[] = [];

  // 1. Prioritize resolved mentionedUsers from backend (fetched live from Users table)
  (mentionedUsers || []).forEach((u) => {
    if (u && u.id) {
      userById.set(u.id, u);
      if (u.name) {
        userByName.set(u.name.toLowerCase(), u);
        const clean = cleanMentionName(u.name);
        if (clean) userByName.set(clean.toLowerCase(), u);
        allKnownNames.push(u.name);
        if (clean) allKnownNames.push(clean);
      }
    }
  });

  // 2. Include available workspace members as fallback
  (availableMembers || []).forEach((m) => {
    if (!userById.has(m.id)) {
      userById.set(m.id, m);
    }
    const lower = m.name.toLowerCase();
    if (!userByName.has(lower)) {
      userByName.set(lower, m);
      allKnownNames.push(m.name);
    }
    const clean = cleanMentionName(m.name);
    if (clean && !userByName.has(clean.toLowerCase())) {
      userByName.set(clean.toLowerCase(), m);
      allKnownNames.push(clean);
    }
  });

  // Build regex patterns for known member names (longest first)
  const uniqueNames = Array.from(new Set(allKnownNames.filter(Boolean))).sort(
    (a, b) => b.length - a.length,
  );
  const escapedNames = uniqueNames.map((n) =>
    n.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&'),
  );

  // Pattern matching:
  // 1. Canonical mentions: @<userId>
  // 2. Legacy tokenized mentions: @[Name](userId)
  // 3. URLs: https?://...
  // 4. Known names with optional legacy ID suffix: @Name(-[a-zA-Z0-9]+)?
  // 5. General mention pattern for any remaining @name or @name-id
  const namePattern =
    escapedNames.length > 0
      ? `|@(?:${escapedNames.join('|')})(?:-[a-zA-Z0-9]+)?\\b`
      : '';
  const genericMentionPattern = '|@[a-zA-Z0-9_]+(?:-[a-zA-Z0-9]+)?\\b';

  const regex = new RegExp(
    `(@<([^<>\\s]+)>|@\\[([^\\]]+)\\]\\(([^)]+)\\)|https?:\\/\\/[^\\s]+${namePattern}${genericMentionPattern})`,
    'g',
  );

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      parts.push(content.substring(lastIndex, match.index));
    }

    const matchedStr = match[0];

    if (matchedStr.startsWith('@<')) {
      // Canonical mention token: @<userId>
      const memberUserId = match[2];
      const matchedUser = userById.get(memberUserId);
      const displayName = matchedUser?.name
        ? cleanMentionName(matchedUser.name)
        : 'Former Member';

      parts.push(
        <span
          key={`canonical-mention-${match.index}`}
          title={
            matchedUser?.email
              ? `${displayName} (${matchedUser.email})`
              : displayName
          }
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 mx-0.5 rounded-md font-semibold text-[11px] bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/30 transition-all hover:bg-indigo-100 dark:hover:bg-indigo-500/25 cursor-default select-none shadow-2xs"
        >
          <span className="text-indigo-500 dark:text-indigo-400 font-bold">@</span>
          <span>{displayName}</span>
        </span>,
      );
    } else if (matchedStr.startsWith('@[')) {
      // Legacy tokenized mention: @[Name](userId)
      const tokenName = match[3];
      const memberUserId = match[4];

      const matchedUser = userById.get(memberUserId);
      const displayName = matchedUser?.name
        ? cleanMentionName(matchedUser.name)
        : cleanMentionName(tokenName);

      parts.push(
        <span
          key={`mention-${match.index}`}
          title={
            matchedUser?.email
              ? `${displayName} (${matchedUser.email})`
              : displayName
          }
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 mx-0.5 rounded-md font-semibold text-[11px] bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/30 transition-all hover:bg-indigo-100 dark:hover:bg-indigo-500/25 cursor-default select-none shadow-2xs"
        >
          <span className="text-indigo-500 dark:text-indigo-400 font-bold">@</span>
          <span>{displayName}</span>
        </span>,
      );
    } else if (matchedStr.startsWith('@')) {
      // Plain @Name or legacy @Name-id mention (e.g. @rushi or @rushi-6adRff)
      const rawMention = matchedStr.slice(1);

      const suffixMatch = rawMention.match(/^(.*?)-([a-zA-Z0-9]{4,})$/);
      const baseName = suffixMatch ? suffixMatch[1] : rawMention;
      const suffixId = suffixMatch ? suffixMatch[2] : null;

      let matchedUser =
        userByName.get(rawMention.toLowerCase()) ||
        userByName.get(baseName.toLowerCase());

      if (!matchedUser && suffixId) {
        userById.forEach((user, id) => {
          if (
            !matchedUser &&
            (id.toLowerCase().includes(suffixId.toLowerCase()) ||
              id.startsWith(suffixId) ||
              id.endsWith(suffixId))
          ) {
            matchedUser = user;
          }
        });
      }

      if (!matchedUser && (mentionedUsers || []).length === 1 && mentionedUsers![0]) {
        matchedUser = mentionedUsers![0];
      }

      const displayName = matchedUser?.name
        ? cleanMentionName(matchedUser.name)
        : cleanMentionName(baseName);

      parts.push(
        <span
          key={`plain-mention-${match.index}`}
          title={
            matchedUser?.email
              ? `${displayName} (${matchedUser.email})`
              : displayName
          }
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 mx-0.5 rounded-md font-semibold text-[11px] bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/30 transition-all hover:bg-indigo-100 dark:hover:bg-indigo-500/25 cursor-default select-none shadow-2xs"
        >
          <span className="text-indigo-500 dark:text-indigo-400 font-bold">@</span>
          <span>{displayName}</span>
        </span>,
      );
    } else if (
      matchedStr.startsWith('http://') ||
      matchedStr.startsWith('https://')
    ) {
      parts.push(
        <a
          key={`link-${match.index}`}
          href={matchedStr}
          target="_blank"
          rel="noopener noreferrer"
          className="text-indigo-600 dark:text-indigo-400 hover:underline break-all font-medium"
        >
          {matchedStr}
        </a>,
      );
    }

    lastIndex = match.index + matchedStr.length;
  }

  if (lastIndex < content.length) {
    parts.push(content.substring(lastIndex));
  }

  return parts.length > 0 ? parts : content;
}
