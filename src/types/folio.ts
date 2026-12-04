export type ThemeMode = 'light' | 'dark' | 'system';

export type LayoutMode = 'single' | 'double' | 'auto';

export type FitMode = 'fit-page' | 'fit-width' | 'fit-height' | 'custom';

export type FlipMode = 'realistic' | 'smooth' | 'minimal' | 'instant';

export type ReadingPresetId =
  | 'daylight'
  | 'warm-night'
  | 'study-focus'
  | 'library-atmosphere'
  | 'minimal-reading';

export interface Book {
  id: string;
  title: string;
  author?: string;
  description?: string;
  originalFileName: string;
  mimeType: 'application/pdf';
  fileBlob: Blob;
  fileSize: number;
  checksum?: string;
  pageCount: number;
  coverBlob?: Blob;
  isFavorite?: boolean;
  isSample?: boolean;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt?: number;
}

export interface BookSettings {
  bookId: string;
  templateId: string;
  soundProfileId: string | 'silent';
  volume: number;
  layoutMode: LayoutMode;
  zoom: number;
  fitMode: FitMode;
  lastPage: number;
  flipMode: FlipMode;
}

export interface ReadingProgress {
  bookId: string;
  currentPage: number;
  totalPages: number;
  percent: number;
  lastReadAt: number;
  accumulatedSessionMs: number;
}

export interface Bookmark {
  id: string;
  bookId: string;
  pageNumber: number;
  label?: string;
  note?: string;
  createdAt: number;
}

export interface PageNote {
  id: string;
  bookId: string;
  pageNumber: number;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface HighlightRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextHighlight {
  id: string;
  bookId: string;
  pageNumber: number;
  text: string;
  color: 'amber' | 'sage' | 'ink';
  rectangles: HighlightRect[];
  createdAt: number;
}

export interface Collection {
  id: string;
  name: string;
  description?: string;
  sortOrder: number;
  createdAt: number;
}

export interface BookCollection {
  bookId: string;
  collectionId: string;
}

export interface PdfTextIndexEntry {
  bookId: string;
  pageNumber: number;
  text: string;
  normalizedText: string;
}

export interface OcrPageRecord {
  bookId: string;
  pageNumber: number;
  text: string;
  language: string;
  processedAt: number;
}

export interface AppSettingRecord {
  key: string;
  value: unknown;
  updatedAt: number;
}

export interface ReadingSession {
  id: string;
  bookId: string;
  startedAt: number;
  endedAt: number;
  pagesVisited: number;
}

export interface GlobalPreferences {
  theme: ThemeMode;
  defaultTemplateId: string;
  defaultSoundProfileId: string | 'silent';
  defaultVolume: number;
  soundDirectionVariation: boolean;
  globalMute: boolean;
  defaultLayoutMode: LayoutMode;
  defaultFlipMode: FlipMode;
  defaultZoom: number;
  reducedMotionOverride: boolean;
  highContrastControls: boolean;
  firstRunNoticeSeen: boolean;
  readerHintDismissed: boolean;
  ocrOptIn: boolean;
  ocrLanguage: string;
  activePreset: ReadingPresetId;
}

export interface BookTemplateDefinition {
  id: string;
  name: string;
  category: 'Classic' | 'Modern' | 'Archival' | 'Editorial';
  descriptor: string;
  studioBg: string;
  studioBgDark: string;
  coverFrameColor: string;
  coverBorderColor: string;
  paperTint: string;
  pageEdgeColor: string;
  spineShadowStrength: number;
  pageRadiusPx: number;
  framePaddingPx: number;
  showPageStack: boolean;
  showCornerRibbon: boolean;
  spreadAspectHint: 'standard' | 'wide';
}

export type SoundFamily =
  | 'Classic Paper'
  | 'Hardcover'
  | 'Vintage'
  | 'Magazine'
  | 'Ambient'
  | 'Silent';

export interface SoundProfileDefinition {
  id: string;
  name: string;
  family: SoundFamily;
  descriptor: string;
  durationMs: number;
  baseFreqHz: number;
  crispness: number;
  warmth: number;
  thudLevel: number;
}

export interface PdfOutlineItem {
  title: string;
  pageNumber: number;
  items?: PdfOutlineItem[];
}

export interface SearchMatch {
  pageNumber: number;
  snippet: string;
  matchCount: number;
  source: 'embedded' | 'ocr';
}

export interface FolioBackupBookEntry {
  book: Omit<Book, 'fileBlob' | 'coverBlob'>;
  pdfBase64?: string;
  coverBase64?: string;
}

export interface FolioBackupArchive {
  format: 'folio-backup';
  formatVersion: number;
  appVersion: string;
  createdAt: number;
  includesOriginalPdfs: boolean;
  bookCount: number;
  checksum: string;
  books: FolioBackupBookEntry[];
  bookSettings: BookSettings[];
  readingProgress: ReadingProgress[];
  bookmarks: Bookmark[];
  notes: PageNote[];
  highlights: TextHighlight[];
  collections: Collection[];
  bookCollections: BookCollection[];
  appSettings: AppSettingRecord[];
}
