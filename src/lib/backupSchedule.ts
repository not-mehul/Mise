// ============================================================
// The automatic backup's schedule and how many files it keeps. Kept
// apart from backup.ts so loading the app doesn't load fflate, which
// only building or reading a backup needs.
// ============================================================

export const BACKUP_PREFIX = 'mise-backup';
export const KEEP_BACKUPS = 5;
const DAY_MS = 86_400_000;
const EVERY_MS = { daily: DAY_MS, weekly: 7 * DAY_MS, monthly: 30 * DAY_MS } as const;

/** Whether the automatic backup is due: daily, weekly (the default) or monthly; never when off. */
export function isBackupDue(lastBackupAt: string | undefined, now = Date.now(), every: keyof typeof EVERY_MS | 'off' = 'weekly'): boolean {
  if (every === 'off') return false;
  // An hour of slack so the backup doesn't drift later each time.
  return !lastBackupAt || now - Date.parse(lastBackupAt) >= EVERY_MS[every] - 3_600_000;
}

/** Backup file names to delete so only the newest `keep` remain. */
export function backupsToPrune(names: readonly string[], keep = KEEP_BACKUPS): string[] {
  return names
    .filter((n) => n.startsWith(`${BACKUP_PREFIX}-`) && n.endsWith('.zip'))
    .sort()
    .reverse()
    .slice(keep);
}
