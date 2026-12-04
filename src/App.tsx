import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { PreferencesProvider } from './hooks/useFolioPreferences';
import { OfflineIndicator } from './components/ui/PWAControls';
import { LandingPage } from './features/landing/LandingPage';

const LibraryPage = lazy(() =>
  import('./features/library/LibraryPage').then((m) => ({ default: m.LibraryPage }))
);
const ReadingStudioPage = lazy(() =>
  import('./features/reader/ReadingStudioPage').then((m) => ({ default: m.ReadingStudioPage }))
);
const TemplatesPage = lazy(() =>
  import('./features/templates/TemplatesPage').then((m) => ({ default: m.TemplatesPage }))
);
const SoundsPage = lazy(() =>
  import('./features/sounds/SoundsPage').then((m) => ({ default: m.SoundsPage }))
);
const SettingsPage = lazy(() =>
  import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const PrivacyStoragePage = lazy(() =>
  import('./features/privacy-storage/PrivacyStoragePage').then((m) => ({
    default: m.PrivacyStoragePage,
  }))
);
const BackupImportPage = lazy(() =>
  import('./features/backup/BackupImportPage').then((m) => ({ default: m.BackupImportPage }))
);

const RouteFallback: React.FC = () => (
  <div className="flex min-h-screen items-center justify-center bg-[var(--folio-bg)] text-sm text-[var(--folio-stone)]">
    Loading Folio…
  </div>
);

const NotFoundPage: React.FC = () => (
  <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--folio-bg)] p-6 text-center text-[var(--folio-ink)]">
    <h1 className="font-display text-3xl font-semibold">Page not found</h1>
    <p className="mt-2 text-sm text-[var(--folio-stone)]">
      Return to your bookshelf or start page to continue reading.
    </p>
    <div className="mt-6 flex gap-3">
      <Link
        to="/library"
        className="rounded-lg bg-[var(--folio-ink)] px-4 py-2 text-sm font-medium text-[var(--folio-bg)]"
      >
        Open Library
      </Link>
      <Link
        to="/"
        className="rounded-lg border border-[var(--folio-border-strong)] px-4 py-2 text-sm font-medium text-[var(--folio-ink)]"
      >
        Home
      </Link>
    </div>
  </div>
);

export default function App() {
  return (
    <PreferencesProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/reader/:bookId" element={<ReadingStudioPage />} />
            <Route path="/templates" element={<TemplatesPage />} />
            <Route path="/sounds" element={<SoundsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/privacy-storage" element={<PrivacyStoragePage />} />
            <Route path="/backup/import" element={<BackupImportPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
        <OfflineIndicator />
      </BrowserRouter>
    </PreferencesProvider>
  );
}
