import { db, getGlobalPreferences } from './db';
import {
  computeFileChecksum,
  deriveTitleFromFilename,
  validatePdfHeaderBytes,
} from '../pdf/pdfValidation';
import {
  extractPageText,
  extractPdfMetadata,
  openPdfProxy,
  renderCoverBlob,
} from '../pdf/pdfDocumentService';
import { normalizeSearchText } from '../search/searchLogic';
import { createSampleMonographPdf } from '../../utils/samplePdfGenerator';
import type {
  Book,
  Bookmark,
  BookSettings,
  Collection,
  OcrPageRecord,
  PageNote,
  ReadingProgress,
  TextHighlight,
} from '../../types/folio';

export type ImportStage = 'validating' | 'reading' | 'metadata' | 'cover' | 'saving' | 'done';

export interface ImportProgressUpdate {
  fileName: string;
  fileSize: number;
  stage: ImportStage;
  percent: number;
}

export async function importPdfFile(
  file: File,
  options?: {
    password?: string;
    isSample?: boolean;
    signal?: AbortSignal;
    onProgress?: (update: ImportProgressUpdate) => void;
  }
): Promise<Book> {
  const report = (stage: ImportStage, percent: number) => {
    options?.onProgress?.({
      fileName: file.name,
      fileSize: file.size,
      stage,
      percent,
    });
  };

  const checkCancelled = () => {
    if (options?.signal?.aborted) {
      throw new DOMException('Import cancelled by user.', 'AbortError');
    }
  };

  report('validating', 10);
  const headSlice = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const validation = validatePdfHeaderBytes(headSlice, file.size);
  if (!validation.valid) {
    throw new Error(validation.reason || 'Invalid PDF file.');
  }
  checkCancelled();

  report('reading', 30);
  const buffer = await file.arrayBuffer();
  const checksum = await computeFileChecksum(buffer);
  const fileBlob = new Blob([buffer], { type: 'application/pdf' });
  checkCancelled();

  report('metadata', 55);
  const proxy = await openPdfProxy(fileBlob, options?.password);
  let meta;
  let coverBlob: Blob | undefined;
  const initialTextEntries: Array<{ pageNumber: number; text: string; normalizedText: string }> = [];

  try {
    meta = await extractPdfMetadata(proxy);
    checkCancelled();

    report('cover', 75);
    coverBlob = await renderCoverBlob(proxy);
    checkCancelled();

    // Index up to first 60 pages immediately if text exists; remaining pages can be indexed lazily in reader
    const indexLimit = Math.min(proxy.numPages, 60);
    for (let p = 1; p <= indexLimit; p++) {
      if (options?.signal?.aborted) break;
      try {
        const text = await extractPageText(proxy, p);
        initialTextEntries.push({
          pageNumber: p,
          text,
          normalizedText: normalizeSearchText(text),
        });
      } catch {
        // Ignore single-page text extraction errors
      }
    }
  } finally {
    await proxy.cleanup();
  }

  checkCancelled();
  report('saving', 90);

  const prefs = await getGlobalPreferences();
  const now = Date.now();
  const bookId = crypto.randomUUID ? crypto.randomUUID() : `book-${now}-${Math.random().toString(36).slice(2, 8)}`;

  const book: Book = {
    id: bookId,
    title: meta.title || deriveTitleFromFilename(file.name),
    author: meta.author,
    description: meta.description,
    originalFileName: file.name,
    mimeType: 'application/pdf',
    fileBlob,
    fileSize: file.size,
    checksum,
    pageCount: meta.pageCount,
    coverBlob,
    isFavorite: false,
    isSample: options?.isSample ?? false,
    createdAt: now,
    updatedAt: now,
  };

  const settings: BookSettings = {
    bookId,
    templateId: prefs.defaultTemplateId,
    soundProfileId: prefs.defaultSoundProfileId,
    volume: prefs.defaultVolume,
    layoutMode: prefs.defaultLayoutMode,
    zoom: prefs.defaultZoom,
    fitMode: 'fit-page',
    lastPage: 1,
    flipMode: prefs.defaultFlipMode,
  };

  const progress: ReadingProgress = {
    bookId,
    currentPage: 1,
    totalPages: meta.pageCount,
    percent: meta.pageCount > 0 ? Math.round((1 / meta.pageCount) * 100) : 0,
    lastReadAt: now,
    accumulatedSessionMs: 0,
  };

  await db.transaction(
    'rw',
    [db.books, db.bookSettings, db.readingProgress, db.pdfTextIndex],
    async () => {
      await db.books.put(book);
      await db.bookSettings.put(settings);
      await db.readingProgress.put(progress);
      if (initialTextEntries.length > 0) {
        await db.pdfTextIndex.bulkPut(
          initialTextEntries.map((entry) => ({
            bookId,
            pageNumber: entry.pageNumber,
            text: entry.text,
            normalizedText: entry.normalizedText,
          }))
        );
      }
    }
  );

  report('done', 100);
  return book;
}

export async function importSampleMonograph(): Promise<Book> {
  const existingSample = await db.books.filter((b) => Boolean(b.isSample)).first();
  if (existingSample) return existingSample;

  const sample = createSampleMonographPdf();
  const sampleBytes = new Uint8Array(sample.bytes);
  const file = new File([sampleBytes], sample.fileName, { type: 'application/pdf' });
  const imported = await importPdfFile(file, { isSample: true });
  await db.books.update(imported.id, {
    title: sample.title,
    author: sample.author,
    description:
      'An editorial introduction to Folio covering tactile spreads, twelve book frames, fifteen offline paper sounds, and local-first privacy.',
  });
  return (await db.books.get(imported.id)) ?? imported;
}

export async function deleteBookCascade(bookId: string): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.books,
      db.bookSettings,
      db.readingProgress,
      db.bookmarks,
      db.notes,
      db.highlights,
      db.bookCollections,
      db.pdfTextIndex,
      db.ocrPages,
      db.readingSessions,
    ],
    async () => {
      await db.books.delete(bookId);
      await db.bookSettings.delete(bookId);
      await db.readingProgress.delete(bookId);
      await db.bookmarks.where('bookId').equals(bookId).delete();
      await db.notes.where('bookId').equals(bookId).delete();
      await db.highlights.where('bookId').equals(bookId).delete();
      await db.bookCollections.where('bookId').equals(bookId).delete();
      await db.pdfTextIndex.where('bookId').equals(bookId).delete();
      await db.ocrPages.where('bookId').equals(bookId).delete();
      await db.readingSessions.where('bookId').equals(bookId).delete();
    }
  );
}

export async function clearAllLocalData(): Promise<void> {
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
      db.pdfTextIndex,
      db.ocrPages,
      db.readingSessions,
    ],
    async () => {
      await Promise.all([
        db.books.clear(),
        db.bookSettings.clear(),
        db.readingProgress.clear(),
        db.bookmarks.clear(),
        db.notes.clear(),
        db.highlights.clear(),
        db.collections.clear(),
        db.bookCollections.clear(),
        db.pdfTextIndex.clear(),
        db.ocrPages.clear(),
        db.readingSessions.clear(),
      ]);
    }
  );
}

export async function updateReadingPosition(
  bookId: string,
  pageNumber: number,
  totalPages: number,
  deltaMs = 0
): Promise<void> {
  const now = Date.now();
  const clamped = Math.max(1, Math.min(Math.max(1, totalPages), pageNumber));
  const percent = totalPages > 0 ? Math.min(100, Math.round((clamped / totalPages) * 100)) : 0;

  await db.transaction('rw', [db.books, db.bookSettings, db.readingProgress], async () => {
    await db.books.update(bookId, { lastOpenedAt: now });
    await db.bookSettings.update(bookId, { lastPage: clamped });
    const prev = await db.readingProgress.get(bookId);
    await db.readingProgress.put({
      bookId,
      currentPage: clamped,
      totalPages,
      percent,
      lastReadAt: now,
      accumulatedSessionMs: (prev?.accumulatedSessionMs ?? 0) + Math.max(0, deltaMs),
    });
  });
}

export async function updateBookSettings(
  bookId: string,
  patch: Partial<BookSettings>
): Promise<BookSettings | undefined> {
  await db.bookSettings.update(bookId, patch);
  return db.bookSettings.get(bookId);
}

export async function createBookmark(
  bookId: string,
  pageNumber: number,
  label?: string,
  note?: string
): Promise<Bookmark> {
  const item: Bookmark = {
    id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    bookId,
    pageNumber,
    label: label?.trim() || `Page ${pageNumber}`,
    note: note?.trim() || undefined,
    createdAt: Date.now(),
  };
  await db.bookmarks.put(item);
  return item;
}

export async function savePageNote(
  bookId: string,
  pageNumber: number,
  content: string,
  existingId?: string
): Promise<PageNote> {
  const now = Date.now();
  const note: PageNote = {
    id: existingId ?? `note-${now}-${Math.random().toString(36).slice(2, 7)}`,
    bookId,
    pageNumber,
    content: content.trim(),
    createdAt: now,
    updatedAt: now,
  };
  await db.notes.put(note);
  return note;
}

export async function addTextHighlight(highlight: Omit<TextHighlight, 'id' | 'createdAt'>): Promise<TextHighlight> {
  const item: TextHighlight = {
    ...highlight,
    id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  };
  await db.highlights.put(item);
  return item;
}

export async function ensureCollection(name: string, description?: string): Promise<Collection> {
  const trimmed = name.trim();
  const existing = await db.collections.filter((c) => c.name.toLowerCase() === trimmed.toLowerCase()).first();
  if (existing) return existing;
  const count = await db.collections.count();
  const col: Collection = {
    id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: trimmed,
    description,
    sortOrder: count,
    createdAt: Date.now(),
  };
  await db.collections.put(col);
  return col;
}

export async function saveOcrPage(record: OcrPageRecord): Promise<void> {
  await db.ocrPages.put(record);
}
