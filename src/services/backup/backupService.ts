import { db } from '../storage/db';
import {
  computeArchiveChecksum,
  CURRENT_BACKUP_FORMAT_VERSION,
  validateAndMigrateBackup,
} from './backupValidation';
import type { Book, FolioBackupArchive, FolioBackupBookEntry } from '../../types/folio';

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export async function exportFolioBackup(options: {
  includeOriginalPdfs: boolean;
}): Promise<{ archive: FolioBackupArchive; fileName: string; sizeBytes: number }> {
  const [
    books,
    bookSettings,
    readingProgress,
    bookmarks,
    notes,
    highlights,
    collections,
    bookCollections,
    appSettings,
  ] = await Promise.all([
    db.books.toArray(),
    db.bookSettings.toArray(),
    db.readingProgress.toArray(),
    db.bookmarks.toArray(),
    db.notes.toArray(),
    db.highlights.toArray(),
    db.collections.toArray(),
    db.bookCollections.toArray(),
    db.appSettings.toArray(),
  ]);

  const entries: FolioBackupBookEntry[] = [];
  for (const book of books) {
    const { fileBlob, coverBlob, ...meta } = book;
    const entry: FolioBackupBookEntry = { book: meta };
    if (coverBlob) {
      entry.coverBase64 = await blobToBase64(coverBlob);
    }
    if (options.includeOriginalPdfs && fileBlob) {
      entry.pdfBase64 = await blobToBase64(fileBlob);
    }
    entries.push(entry);
  }

  const basePayload: Omit<FolioBackupArchive, 'checksum'> = {
    format: 'folio-backup',
    formatVersion: CURRENT_BACKUP_FORMAT_VERSION,
    appVersion: '1.0.0',
    createdAt: Date.now(),
    includesOriginalPdfs: options.includeOriginalPdfs,
    bookCount: entries.length,
    books: entries,
    bookSettings,
    readingProgress,
    bookmarks,
    notes,
    highlights,
    collections,
    bookCollections,
    appSettings,
  };

  const checksum = computeArchiveChecksum(basePayload);
  const archive: FolioBackupArchive = { ...basePayload, checksum };
  const json = JSON.stringify(archive, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const dateStr = new Date().toISOString().slice(0, 10);
  const fileName = `folio-backup-${dateStr}.folio-backup`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { archive, fileName, sizeBytes: blob.size };
}

export type DuplicatePolicy = 'skip' | 'overwrite' | 'copy';

export async function parseBackupFile(file: File) {
  const text = await file.text();
  return validateAndMigrateBackup(text);
}

export async function restoreFolioBackup(
  archive: FolioBackupArchive,
  duplicatePolicy: DuplicatePolicy
): Promise<{ importedBooks: number; skippedBooks: number }> {
  let importedBooks = 0;
  let skippedBooks = 0;

  await db.transaction(
    'rw',
    [
      db.books,
      db.bookSettings,
      db.readingProgress,
      db.bookmarks,
      db.notes,
      db.highlights,
      db.collections,
      db.bookCollections,
      db.appSettings,
    ],
    async () => {
      const idMap = new Map<string, string>();

      for (const entry of archive.books) {
        const existing = await db.books.get(entry.book.id);
        let targetId = entry.book.id;

        if (existing) {
          if (duplicatePolicy === 'skip') {
            skippedBooks++;
            continue;
          }
          if (duplicatePolicy === 'copy') {
            targetId = `${entry.book.id}-copy-${Date.now().toString(36)}`;
          }
        }

        idMap.set(entry.book.id, targetId);

        const pdfBlob = entry.pdfBase64
          ? base64ToBlob(entry.pdfBase64, 'application/pdf')
          : existing?.fileBlob;

        if (!pdfBlob) {
          // Metadata-only backup without PDF bytes on a device without the PDF: skip creating a broken book record
          skippedBooks++;
          continue;
        }

        const coverBlob = entry.coverBase64
          ? base64ToBlob(entry.coverBase64, 'image/webp')
          : existing?.coverBlob;

        const restoredBook: Book = {
          ...entry.book,
          id: targetId,
          title:
            existing && duplicatePolicy === 'copy'
              ? `${entry.book.title} (Copy)`
              : entry.book.title,
          fileBlob: pdfBlob,
          coverBlob,
          updatedAt: Date.now(),
        };

        await db.books.put(restoredBook);
        importedBooks++;
      }

      for (const setting of archive.bookSettings) {
        const mapped = idMap.get(setting.bookId);
        if (mapped) await db.bookSettings.put({ ...setting, bookId: mapped });
      }
      for (const prog of archive.readingProgress) {
        const mapped = idMap.get(prog.bookId);
        if (mapped) await db.readingProgress.put({ ...prog, bookId: mapped });
      }
      for (const bm of archive.bookmarks) {
        const mapped = idMap.get(bm.bookId);
        if (mapped) {
          await db.bookmarks.put({
            ...bm,
            id: mapped === bm.bookId ? bm.id : `${bm.id}-${mapped}`,
            bookId: mapped,
          });
        }
      }
      for (const note of archive.notes) {
        const mapped = idMap.get(note.bookId);
        if (mapped) {
          await db.notes.put({
            ...note,
            id: mapped === note.bookId ? note.id : `${note.id}-${mapped}`,
            bookId: mapped,
          });
        }
      }
      for (const hl of archive.highlights) {
        const mapped = idMap.get(hl.bookId);
        if (mapped) {
          await db.highlights.put({
            ...hl,
            id: mapped === hl.bookId ? hl.id : `${hl.id}-${mapped}`,
            bookId: mapped,
          });
        }
      }
      if (archive.collections.length > 0) {
        await db.collections.bulkPut(archive.collections);
      }
      for (const bc of archive.bookCollections) {
        const mapped = idMap.get(bc.bookId);
        if (mapped) {
          await db.bookCollections.put({ bookId: mapped, collectionId: bc.collectionId });
        }
      }
      if (archive.appSettings.length > 0) {
        await db.appSettings.bulkPut(archive.appSettings);
      }
    }
  );

  return { importedBooks, skippedBooks };
}
