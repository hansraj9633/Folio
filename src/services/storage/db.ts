import Dexie, { type Table } from 'dexie';
import type {
  AppSettingRecord,
  Book,
  BookCollection,
  Bookmark,
  BookSettings,
  Collection,
  GlobalPreferences,
  OcrPageRecord,
  PageNote,
  PdfTextIndexEntry,
  ReadingProgress,
  ReadingSession,
  TextHighlight,
} from '../../types/folio';

export const DEFAULT_PREFERENCES: GlobalPreferences = {
  theme: 'system',
  defaultTemplateId: 'classic-hardcover',
  defaultSoundProfileId: 'standard-paper',
  defaultVolume: 0.45,
  soundDirectionVariation: true,
  globalMute: false,
  defaultLayoutMode: 'auto',
  defaultFlipMode: 'realistic',
  defaultZoom: 1,
  reducedMotionOverride: false,
  highContrastControls: false,
  firstRunNoticeSeen: false,
  readerHintDismissed: false,
  ocrOptIn: false,
  ocrLanguage: 'eng',
  activePreset: 'daylight',
};

export class FolioDatabase extends Dexie {
  books!: Table<Book, string>;
  bookSettings!: Table<BookSettings, string>;
  readingProgress!: Table<ReadingProgress, string>;
  bookmarks!: Table<Bookmark, string>;
  notes!: Table<PageNote, string>;
  highlights!: Table<TextHighlight, string>;
  collections!: Table<Collection, string>;
  bookCollections!: Table<BookCollection, [string, string]>;
  pdfTextIndex!: Table<PdfTextIndexEntry, [string, number]>;
  ocrPages!: Table<OcrPageRecord, [string, number]>;
  appSettings!: Table<AppSettingRecord, string>;
  readingSessions!: Table<ReadingSession, string>;

  constructor() {
    super('FolioLocalLibraryDB');

    this.version(1).stores({
      books: 'id, title, author, lastOpenedAt, createdAt, checksum',
      bookSettings: 'bookId, templateId, soundProfileId',
      readingProgress: 'bookId, lastReadAt',
      bookmarks: 'id, bookId, [bookId+pageNumber], createdAt',
      notes: 'id, bookId, [bookId+pageNumber], updatedAt',
      highlights: 'id, bookId, [bookId+pageNumber], createdAt',
      collections: 'id, name, sortOrder, createdAt',
      bookCollections: '[bookId+collectionId], bookId, collectionId',
      pdfTextIndex: '[bookId+pageNumber], bookId',
      ocrPages: '[bookId+pageNumber], bookId',
      appSettings: 'key, updatedAt',
      readingSessions: 'id, bookId, startedAt',
    });
  }
}

export const db = new FolioDatabase();

export async function getGlobalPreferences(): Promise<GlobalPreferences> {
  const rows = await db.appSettings.toArray();
  const merged: GlobalPreferences = { ...DEFAULT_PREFERENCES };
  for (const row of rows) {
    if (row.key in merged) {
      (merged as unknown as Record<string, unknown>)[row.key] = row.value;
    }
  }
  return merged;
}

export async function updateGlobalPreferences(
  patch: Partial<GlobalPreferences>
): Promise<GlobalPreferences> {
  const now = Date.now();
  const entries: AppSettingRecord[] = Object.entries(patch).map(([key, value]) => ({
    key,
    value,
    updatedAt: now,
  }));
  await db.appSettings.bulkPut(entries);
  if (patch.theme && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem('folio-theme', patch.theme);
    } catch {
      // Ignore storage restriction
    }
  }
  return getGlobalPreferences();
}
