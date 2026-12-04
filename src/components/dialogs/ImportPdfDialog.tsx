import React, { useRef, useState } from 'react';
import { Upload, FileText, X, AlertCircle, Lock, BookOpen } from 'lucide-react';
import {
  importPdfFile,
  importSampleMonograph,
  type ImportProgressUpdate,
} from '../../services/storage/libraryService';
import { PasswordRequiredError } from '../../services/pdf/pdfDocumentService';
import { isQuotaExceededError } from '../../services/storage/storageQuota';
import { formatBytes } from '../../services/pdf/pdfValidation';
import type { Book } from '../../types/folio';

interface ImportPdfDialogProps {
  open: boolean;
  onClose: () => void;
  onImported: (books: Book[]) => void;
}

const STAGE_LABEL: Record<ImportProgressUpdate['stage'], string> = {
  validating: 'Validating PDF signature…',
  reading: 'Reading local file bytes…',
  metadata: 'Extracting metadata & text index…',
  cover: 'Rendering local cover preview…',
  saving: 'Saving to IndexedDB…',
  done: 'Ready on your bookshelf',
};

export const ImportPdfDialog: React.FC<ImportPdfDialogProps> = ({
  open,
  onClose,
  onImported,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [dragOver, setDragOver] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<ImportProgressUpdate | null>(null);
  const [queueIndex, setQueueIndex] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [quotaError, setQuotaError] = useState(false);

  // Password prompt state for encrypted PDFs
  const [passwordPromptFile, setPasswordPromptFile] = useState<File | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordWrong, setPasswordWrong] = useState(false);

  if (!open) return null;

  const resetState = () => {
    setSelectedFiles([]);
    setImporting(false);
    setProgress(null);
    setQueueIndex(0);
    setErrorMsg(null);
    setQuotaError(false);
    setPasswordPromptFile(null);
    setPasswordInput('');
    setPasswordWrong(false);
  };

  const handleClose = () => {
    if (importing && abortRef.current) {
      abortRef.current.abort();
    }
    resetState();
    onClose();
  };

  const processFiles = async (files: File[], overridePassword?: string) => {
    if (files.length === 0) return;
    setErrorMsg(null);
    setQuotaError(false);
    setImporting(true);

    const controller = new AbortController();
    abortRef.current = controller;
    const imported: Book[] = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setQueueIndex(i + 1);
        try {
          const book = await importPdfFile(file, {
            password: overridePassword,
            signal: controller.signal,
            onProgress: (u) => setProgress(u),
          });
          imported.push(book);
        } catch (err: unknown) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            setErrorMsg('Import cancelled. Existing library books remain untouched.');
            break;
          }
          if (err instanceof PasswordRequiredError) {
            setImporting(false);
            setPasswordPromptFile(file);
            setPasswordWrong(err.incorrectPassword);
            setSelectedFiles(files.slice(i));
            return;
          }
          if (isQuotaExceededError(err)) {
            setQuotaError(true);
            setErrorMsg(
              'Browser storage quota exceeded. Remove unused books or export a backup before freeing space.'
            );
            break;
          }
          setErrorMsg(
            err instanceof Error
              ? `${file.name}: ${err.message}`
              : `${file.name}: Could not import this file.`
          );
        }
      }

      if (imported.length > 0) {
        onImported(imported);
        if (!errorMsg) {
          resetState();
          onClose();
        }
      }
    } finally {
      setImporting(false);
      abortRef.current = null;
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    if (list.length > 0) {
      setSelectedFiles(list);
      void processFiles(list);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const list = Array.from(e.dataTransfer.files);
    if (list.length > 0) {
      setSelectedFiles(list);
      void processFiles(list);
    }
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordPromptFile || !passwordInput) return;
    const filesToRun = selectedFiles.length > 0 ? selectedFiles : [passwordPromptFile];
    const pw = passwordInput;
    setPasswordPromptFile(null);
    setPasswordInput('');
    void processFiles(filesToRun, pw);
  };

  const handleImportSample = async () => {
    setErrorMsg(null);
    setImporting(true);
    try {
      const sample = await importSampleMonograph();
      onImported([sample]);
      resetState();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to prepare sample monograph.');
      setImporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-pdf-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-xl rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6 sm:p-8 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="import-pdf-title"
              className="font-display text-2xl font-semibold text-[var(--folio-ink)]"
            >
              Import PDF to Bookshelf
            </h2>
            <p className="mt-1 text-sm text-[var(--folio-stone)]">
              Files are validated and stored locally in IndexedDB. Nothing is uploaded.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close import dialog"
            onClick={handleClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--folio-border)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {passwordPromptFile ? (
          <form onSubmit={handlePasswordSubmit} className="mt-6 space-y-4">
            <div className="rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-[var(--folio-ink)]">
                <Lock className="h-4 w-4 text-[var(--folio-bronze-deep)]" />
                <span>Password required for {passwordPromptFile.name}</span>
              </div>
              <p className="mt-1 text-xs text-[var(--folio-stone)]">
                Your password is used locally to open this PDF and is never stored.
              </p>
              {passwordWrong && (
                <p className="mt-2 text-xs font-medium text-[var(--folio-danger)]">
                  Incorrect password. Please try again.
                </p>
              )}
              <input
                type="password"
                autoFocus
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter document password"
                className="mt-3 w-full rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-surface)] px-3 py-2 text-sm text-[var(--folio-ink)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="rounded-lg border border-[var(--folio-border)] px-4 py-2 text-sm text-[var(--folio-stone)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--folio-ink)] px-4 py-2 text-sm font-medium text-[var(--folio-bg)]"
              >
                Unlock &amp; Import
              </button>
            </div>
          </form>
        ) : importing && progress ? (
          <div className="mt-6 space-y-4 rounded-xl border border-[var(--folio-border)] bg-[var(--folio-bg)] p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="h-5 w-5 shrink-0 text-[var(--folio-bronze-deep)]" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--folio-ink)]">
                    {progress.fileName}
                  </p>
                  <p className="text-xs text-[var(--folio-stone)] tabular-nums">
                    {formatBytes(progress.fileSize)}
                    {selectedFiles.length > 1
                      ? ` · File ${queueIndex} of ${selectedFiles.length}`
                      : ''}
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs text-[var(--folio-stone)] tabular-nums">
                {progress.percent}%
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--folio-surface-muted)]">
              <div
                className="h-full bg-[var(--folio-bronze)] transition-all duration-200"
                style={{ width: `${progress.percent}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-xs text-[var(--folio-stone)]">
              <span>{STAGE_LABEL[progress.stage]}</span>
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="font-medium text-[var(--folio-ink)] underline underline-offset-4"
              >
                Cancel import
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              className={`rounded-xl border-2 border-dashed p-8 text-center transition ${
                dragOver
                  ? 'border-[var(--folio-bronze)] bg-[var(--folio-bg)]'
                  : 'border-[var(--folio-border-strong)] bg-[var(--folio-bg)]/60'
              }`}
            >
              <Upload className="mx-auto h-7 w-7 text-[var(--folio-bronze-deep)]" />
              <p className="mt-3 text-sm font-medium text-[var(--folio-ink)]">
                Drag and drop one or more PDF files here
              </p>
              <p className="mt-1 text-xs text-[var(--folio-stone)]">
                Accepted format: valid PDF binary (.pdf) · Multi-select supported
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                multiple
                onChange={handleFileChange}
                className="sr-only"
                aria-label="Choose PDF files from device"
              />

              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-lg bg-[var(--folio-ink)] px-5 py-2.5 text-sm font-medium text-[var(--folio-bg)] transition hover:opacity-90 min-h-[42px]"
                >
                  Choose PDF
                </button>
                <button
                  type="button"
                  onClick={handleImportSample}
                  className="inline-flex items-center gap-2 rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-surface)] px-4 py-2.5 text-sm font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-bronze)] min-h-[42px]"
                >
                  <BookOpen className="h-4 w-4 text-[var(--folio-bronze-deep)]" />
                  Open Sample Monograph
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-[var(--folio-danger)]/40 bg-[var(--folio-danger)]/8 p-3.5 text-sm text-[var(--folio-danger)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p>{errorMsg}</p>
                  {quotaError && (
                    <a
                      href="/privacy-storage"
                      className="mt-1 inline-block text-xs font-semibold underline underline-offset-4"
                    >
                      Manage Storage &amp; Backups
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
