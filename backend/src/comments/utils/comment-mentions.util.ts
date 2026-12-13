import { In, Repository } from 'typeorm';
import { CommentEntity } from '../entities/comment.entity';
import { UserEntity } from '../../users/entities/user.entity';
import { WorkspaceMemberEntity } from '../../workspaces/entities/workspace-member.entity';

export interface MentionedUserSummary {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

/**
 * Strips legacy appended ID suffixes (e.g. "rushi-6adRff" -> "rushi")
 * so only the user's clean display name is rendered.
 */
export function cleanMentionDisplayName(name: string): string {
  if (!name) return '';
  return name.replace(/-[a-zA-Z0-9]{4,}$/, '').trim() || name.trim();
}

export function escapeRegExp(str: string): string {
  return str.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

/**
 * Extracts and validates mentioned workspace members from explicit DTO user IDs,
 * canonical `@<userId>` tokens, legacy `@[Name](userId)` tokens, and plain `@Name` text.
 *
 * Normalizes valid mentions inside `content` into canonical `@<userId>` tokens so the
 * database stores only user IDs (no duplicate display names or emails).
 */
export function extractAndNormalizeCommentMentions(
  content: string,
  explicitMentionUserIds: string[] | undefined,
  wsMembers: WorkspaceMemberEntity[],
): {
  normalizedContent: string;
  mentionedUserIds: string[];
} {
  const memberById = new Map<string, WorkspaceMemberEntity>();
  for (const member of wsMembers) {
    if (member.userId) {
      memberById.set(member.userId, member);
    }
  }

  const candidateUserIds = new Set<string>();
  const explicitValidIds = new Set<string>();
  const explicitNamesLower = new Set<string>();

  // 1. Explicit mentionUserIds from DTO (validated against workspace members)
  if (Array.isArray(explicitMentionUserIds)) {
    for (const id of explicitMentionUserIds) {
      if (id && typeof id === 'string' && memberById.has(id)) {
        candidateUserIds.add(id);
        explicitValidIds.add(id);
        const member = memberById.get(id);
        if (member?.user?.name) {
          explicitNamesLower.add(member.user.name.toLowerCase());
          explicitNamesLower.add(cleanMentionDisplayName(member.user.name).toLowerCase());
        }
      }
    }
  }

  // 2. Canonical @<userId> mentions already present in content
  const canonicalRegex = /@<([^<>\s]+)>/g;
  let match: RegExpExecArray | null;
  while ((match = canonicalRegex.exec(content)) !== null) {
    if (memberById.has(match[1])) {
      candidateUserIds.add(match[1]);
    }
  }

  // 3. Legacy tokenized markdown mentions: @[Name](userId)
  const tokenRegex = /@\[([^\]]+)\]\(([^)]+)\)/g;
  while ((match = tokenRegex.exec(content)) !== null) {
    if (memberById.has(match[2])) {
      candidateUserIds.add(match[2]);
    }
  }

  // Sort members longest-name-first so multi-word names (e.g. "Bob Smith") match before shorter prefixes
  const sortedMembers = [...wsMembers].sort((a, b) => {
    const lenA = a.user?.name?.length ?? 0;
    const lenB = b.user?.name?.length ?? 0;
    return lenB - lenA;
  });

  // 4. Plain @name and legacy @name-id mentions against workspace members
  for (const member of sortedMembers) {
    if (member.user?.name) {
      const fullLower = member.user.name.toLowerCase();
      const cleanName = cleanMentionDisplayName(member.user.name);
      const cleanLower = cleanName.toLowerCase();

      // Avoid attributing an ambiguous duplicate display name to another member
      // when the caller explicitly selected a specific member with that name.
      const isAmbiguousDuplicate =
        !explicitValidIds.has(member.userId) &&
        (explicitNamesLower.has(fullLower) || explicitNamesLower.has(cleanLower));

      if (!isAmbiguousDuplicate) {
        const escapedFull = escapeRegExp(member.user.name);
        const escapedClean = escapeRegExp(cleanName);
        const plainNameRegex = new RegExp(
          `(^|\\s)@(?:${escapedFull}|${escapedClean})(?:-[a-zA-Z0-9]+)?(?=\\b|[\\s.,!?;:)\\]]|$)`,
          'i',
        );
        if (plainNameRegex.test(content)) {
          candidateUserIds.add(member.userId);
        }
      }
    }

    if (member.userId) {
      const shortId = member.userId.slice(0, 6);
      const idRegex = new RegExp(
        `(^|\\s)@[^\\s@]+-${escapeRegExp(shortId)}\\b`,
        'i',
      );
      if (idRegex.test(content)) {
        candidateUserIds.add(member.userId);
      }
    }
  }

  // Security validation: Only allow mentioning valid members of this workspace
  const mentionedUserIds = Array.from(candidateUserIds).filter((id) =>
    memberById.has(id),
  );

  // Normalize valid mentions in content into canonical @<userId> tokens
  let normalizedContent = content.replace(
    /@\[([^\]]+)\]\(([^)]+)\)/g,
    (_, name: string, targetId: string) => {
      if (memberById.has(targetId)) {
        return `@<${targetId}>`;
      }
      // Strip internal ID for non-workspace users so IDs are never stored or exposed
      return `@${cleanMentionDisplayName(name)}`;
    },
  );

  // Replace plain @Name / legacy @Name-id mentions for validated members
  // Order: longest display names first, preferring explicitly selected IDs on ties
  const validMembersToNormalize = mentionedUserIds
    .map((id) => memberById.get(id)!)
    .filter(Boolean)
    .sort((a, b) => {
      const lenDiff = (b.user?.name?.length ?? 0) - (a.user?.name?.length ?? 0);
      if (lenDiff !== 0) return lenDiff;
      return (explicitValidIds.has(b.userId) ? 1 : 0) - (explicitValidIds.has(a.userId) ? 1 : 0);
    });

  for (const member of validMembersToNormalize) {
    if (member.user?.name) {
      const cleanName = cleanMentionDisplayName(member.user.name);
      const escapedFull = escapeRegExp(member.user.name);
      const escapedClean = escapeRegExp(cleanName);
      const replaceNameRegex = new RegExp(
        `(^|\\s)@(?:${escapedFull}|${escapedClean})(?:-[a-zA-Z0-9]{4,})?(?=\\b|[\\s.,!?;:)\\]]|$)`,
        'gi',
      );
      normalizedContent = normalizedContent.replace(
        replaceNameRegex,
        `$1@<${member.userId}>`,
      );
    }

    if (member.userId) {
      const shortId = member.userId.slice(0, 6);
      const replaceShortIdRegex = new RegExp(
        `(^|\\s)@[^\\s@]+-${escapeRegExp(shortId)}\\b`,
        'gi',
      );
      normalizedContent = normalizedContent.replace(
        replaceShortIdRegex,
        `$1@<${member.userId}>`,
      );
    }
  }

  return {
    normalizedContent,
    mentionedUserIds,
  };
}

/**
 * Resolves canonical `@<userId>`, legacy `@[Name](userId)`, and legacy `@Name-id`
 * mentions inside comment text into clean `@displayName` strings using live Users data.
 */
export function resolveCommentDisplayContent(
  content: string,
  mentionedUserIds: string[],
  userMap: Map<string, MentionedUserSummary>,
): string {
  if (!content) return content;

  const mentionedSet = new Set(mentionedUserIds || []);

  // 1. Canonical @<userId> tokens
  let resolved = content.replace(/@<([^<>\s]+)>/g, (full, id: string) => {
    const user = userMap.get(id);
    if (user) {
      return `@${cleanMentionDisplayName(user.name)}`;
    }
    if (mentionedSet.has(id)) {
      return '@Former Member';
    }
    return full;
  });

  // 2. Legacy tokenized @[Name](userId) mentions
  resolved = resolved.replace(
    /@\[([^\]]+)\]\(([^)]+)\)/g,
    (_, fallbackName: string, id: string) => {
      const user = userMap.get(id);
      const displayName = user
        ? cleanMentionDisplayName(user.name)
        : cleanMentionDisplayName(fallbackName);
      return `@${displayName}`;
    },
  );

  // 3. Clean legacy @Name-id suffixes for known mentioned users
  for (const id of mentionedUserIds || []) {
    const user = userMap.get(id);
    if (user?.name) {
      const cleanName = cleanMentionDisplayName(user.name);
      const escaped = escapeRegExp(cleanName);
      resolved = resolved.replace(
        new RegExp(`@(${escaped})-[a-zA-Z0-9]{4,}\\b`, 'gi'),
        `@${cleanName}`,
      );
    }
  }

  // 4. Clean any remaining legacy @singleword-id suffixes
  resolved = resolved.replace(/@([a-zA-Z0-9_]+)-[a-zA-Z0-9]{4,}\b/g, '@$1');

  return resolved;
}

/**
 * Batch-resolves `mentionedUserIds` across an array of comments into live user profiles
 * from the Users table (in at most ONE query) and resolves comment display content.
 */
export async function hydrateCommentMentions(
  comments: CommentEntity[],
  userRepo: Repository<UserEntity>,
  knownUsersMap?: Map<string, MentionedUserSummary>,
): Promise<CommentEntity[]> {
  if (!comments || comments.length === 0) {
    return comments;
  }

  const userMap = new Map<string, MentionedUserSummary>();
  if (knownUsersMap) {
    knownUsersMap.forEach((value, key) => userMap.set(key, value));
  }

  const missingUserIds = new Set<string>();
  for (const comment of comments) {
    const ids = Array.isArray(comment.mentionedUserIds)
      ? comment.mentionedUserIds
      : [];
    for (const id of ids) {
      if (id && typeof id === 'string' && !userMap.has(id)) {
        missingUserIds.add(id);
      }
    }
  }

  if (missingUserIds.size > 0) {
    const users = await userRepo.find({
      where: { id: In(Array.from(missingUserIds)) },
      select: ['id', 'name', 'email', 'avatarUrl'],
    });
    for (const u of users) {
      userMap.set(u.id, {
        id: u.id,
        name: u.name,
        email: u.email,
        avatarUrl: u.avatarUrl ?? null,
      });
    }
  }

  for (const comment of comments) {
    const ids = Array.isArray(comment.mentionedUserIds)
      ? comment.mentionedUserIds
      : [];
    comment.mentionedUserIds = ids;
    comment.mentionedUsers = ids
      .map((id) => userMap.get(id))
      .filter((u): u is MentionedUserSummary => Boolean(u));
    comment.content = resolveCommentDisplayContent(
      comment.content,
      ids,
      userMap,
    );
  }

  return comments;
}

/**
 * Builds a clean notification preview snippet with resolved `@displayName` mentions.
 */
export function buildCleanNotificationSnippet(
  normalizedContent: string,
  mentionedUserIds: string[],
  userMap: Map<string, MentionedUserSummary>,
  maxLength = 120,
): string {
  const resolved = resolveCommentDisplayContent(
    normalizedContent,
    mentionedUserIds,
    userMap,
  );
  return resolved.length > maxLength
    ? `${resolved.slice(0, maxLength - 3)}...`
    : resolved;
}
