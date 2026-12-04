import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeArchiveChecksum,
  validateAndMigrateBackup,
  CURRENT_BACKUP_FORMAT_VERSION,
} from './backupValidation';
import { searchLocalPages } from '../search/searchLogic';
import type { FolioBackupArchive } from '../../types/folio';

test('validateAndMigrateBackup accepts valid archive and rejects tampered checksum', () => {
  const basePayload: Omit<FolioBackupArchive, 'checksum'> = {
    format: 'folio-backup',
    formatVersion: CURRENT_BACKUP_FORMAT_VERSION,
    appVersion: '1.0.0',
    createdAt: 1796380000000,
    includesOriginalPdfs: false,
    bookCount: 1,
    books: [
      {
        book: {
          id: 'book-1',
          title: 'On Design',
          originalFileName: 'on-design.pdf',
          mimeType: 'application/pdf',
          fileSize: 10240,
          pageCount: 12,
          createdAt: 1796380000000,
          updatedAt: 1796380000000,
        },
      },
    ],
    bookSettings: [],
    readingProgress: [],
    bookmarks: [],
    notes: [],
    highlights: [],
    collections: [],
    bookCollections: [],
    appSettings: [],
  };

  const checksum = computeArchiveChecksum(basePayload);
  const full: FolioBackupArchive = { ...basePayload, checksum };

  const validRes = validateAndMigrateBackup(JSON.stringify(full));
  assert.equal(validRes.valid, true);
  assert.equal(validRes.archive?.bookCount, 1);

  const tampered: FolioBackupArchive = { ...full, checksum: 'deadbeef' };
  const tamperedRes = validateAndMigrateBackup(JSON.stringify(tampered));
  assert.equal(tamperedRes.valid, false);
  assert.ok(tamperedRes.error?.includes('checksum'));
});

test('validateAndMigrateBackup rejects future backup versions and non-folio JSON', () => {
  const wrongFormat = validateAndMigrateBackup(JSON.stringify({ format: 'other', formatVersion: 1 }));
  assert.equal(wrongFormat.valid, false);

  const futureVersion = validateAndMigrateBackup(
    JSON.stringify({ format: 'folio-backup', formatVersion: 99, books: [] })
  );
  assert.equal(futureVersion.valid, false);
  assert.ok(futureVersion.error?.includes('newer'));
});

test('searchLocalPages finds embedded text and falls back to OCR per page without duplicates', () => {
  const matches = searchLocalPages(
    'tactile',
    [
      {
        bookId: 'b1',
        pageNumber: 1,
        text: 'Reading should feel tactile and intentional on every device.',
        normalizedText: 'reading should feel tactile and intentional on every device.',
      },
      {
        bookId: 'b1',
        pageNumber: 2,
        text: '',
        normalizedText: '',
      },
    ],
    [
      {
        bookId: 'b1',
        pageNumber: 1,
        text: 'Duplicate OCR text mentioning tactile reading.',
        language: 'eng',
        processedAt: 1000,
      },
      {
        bookId: 'b1',
        pageNumber: 2,
        text: 'Scanned page recognized locally with tactile paper texture.',
        language: 'eng',
        processedAt: 1000,
      },
    ]
  );

  assert.equal(matches.length, 2);
  assert.equal(matches[0].pageNumber, 1);
  assert.equal(matches[0].source, 'embedded');
  assert.equal(matches[1].pageNumber, 2);
  assert.equal(matches[1].source, 'ocr');
});
