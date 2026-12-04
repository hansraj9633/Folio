import type { FolioBackupArchive } from '../../types/folio';

export const CURRENT_BACKUP_FORMAT_VERSION = 1;

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  archive?: FolioBackupArchive;
  migratedFromVersion?: number;
}

export function computeArchiveChecksum(payload: Omit<FolioBackupArchive, 'checksum'>): string {
  const serialized = JSON.stringify({
    format: payload.format,
    formatVersion: payload.formatVersion,
    createdAt: payload.createdAt,
    includesOriginalPdfs: payload.includesOriginalPdfs,
    bookCount: payload.bookCount,
    bookIds: payload.books.map((b) => b.book.id),
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < serialized.length; i++) {
    hash ^= serialized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function validateAndMigrateBackup(rawText: string): BackupValidationResult {
  if (!rawText || rawText.trim().length === 0) {
    return { valid: false, error: 'The selected backup file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { valid: false, error: 'Invalid archive format: file is not valid JSON.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: 'Invalid backup structure.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.format !== 'folio-backup') {
    return { valid: false, error: 'Not a Folio backup archive (.folio-backup).' };
  }

  const version = typeof obj.formatVersion === 'number' ? obj.formatVersion : 0;
  if (version < 1) {
    return { valid: false, error: 'Unsupported or missing backup format version.' };
  }
  if (version > CURRENT_BACKUP_FORMAT_VERSION) {
    return {
      valid: false,
      error: `Backup version ${version} is newer than this version of Folio supports (v${CURRENT_BACKUP_FORMAT_VERSION}).`,
    };
  }

  if (!Array.isArray(obj.books)) {
    return { valid: false, error: 'Backup archive is missing books data.' };
  }

  const archive: FolioBackupArchive = {
    format: 'folio-backup',
    formatVersion: CURRENT_BACKUP_FORMAT_VERSION,
    appVersion: typeof obj.appVersion === 'string' ? obj.appVersion : '1.0.0',
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    includesOriginalPdfs: Boolean(obj.includesOriginalPdfs),
    bookCount: obj.books.length,
    checksum: typeof obj.checksum === 'string' ? obj.checksum : '',
    books: obj.books as FolioBackupArchive['books'],
    bookSettings: Array.isArray(obj.bookSettings) ? (obj.bookSettings as FolioBackupArchive['bookSettings']) : [],
    readingProgress: Array.isArray(obj.readingProgress)
      ? (obj.readingProgress as FolioBackupArchive['readingProgress'])
      : [],
    bookmarks: Array.isArray(obj.bookmarks) ? (obj.bookmarks as FolioBackupArchive['bookmarks']) : [],
    notes: Array.isArray(obj.notes) ? (obj.notes as FolioBackupArchive['notes']) : [],
    highlights: Array.isArray(obj.highlights) ? (obj.highlights as FolioBackupArchive['highlights']) : [],
    collections: Array.isArray(obj.collections) ? (obj.collections as FolioBackupArchive['collections']) : [],
    bookCollections: Array.isArray(obj.bookCollections)
      ? (obj.bookCollections as FolioBackupArchive['bookCollections'])
      : [],
    appSettings: Array.isArray(obj.appSettings) ? (obj.appSettings as FolioBackupArchive['appSettings']) : [],
  };

  if (archive.checksum) {
    const expected = computeArchiveChecksum({
      format: archive.format,
      formatVersion: archive.formatVersion,
      appVersion: archive.appVersion,
      createdAt: archive.createdAt,
      includesOriginalPdfs: archive.includesOriginalPdfs,
      bookCount: archive.bookCount,
      books: archive.books,
      bookSettings: archive.bookSettings,
      readingProgress: archive.readingProgress,
      bookmarks: archive.bookmarks,
      notes: archive.notes,
      highlights: archive.highlights,
      collections: archive.collections,
      bookCollections: archive.bookCollections,
      appSettings: archive.appSettings,
    });
    if (archive.checksum !== expected) {
      return { valid: false, error: 'Backup checksum verification failed. File may be corrupted.' };
    }
  }

  return { valid: true, archive };
}
