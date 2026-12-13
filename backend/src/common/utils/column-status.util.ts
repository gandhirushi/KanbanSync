export const DONE_COLUMN_REGEX =
  /\b(done|complete|completed|finished|closed|resolved|shipped)\b/i;

export const PENDING_COLUMN_REGEX =
  /\b(backlog|todo|to do|to-do|pending|open|new|icebox)\b/i;

export function isCompletedColumnTitle(title?: string | null): boolean {
  if (!title) return false;
  return DONE_COLUMN_REGEX.test(title);
}

export function isPendingColumnTitle(title?: string | null): boolean {
  if (!title) return false;
  return PENDING_COLUMN_REGEX.test(title);
}
