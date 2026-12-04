import React from 'react';
import { Link } from 'react-router-dom';
import { AppHeader } from '../../components/navigation/AppHeader';
import { PWAInstallButton } from '../../components/ui/PWAControls';
import { useFolioPreferences } from '../../hooks/useFolioPreferences';
import { BOOK_TEMPLATES, READING_PRESETS } from '../../services/templates/templatesCatalog';
import { SOUND_PROFILES } from '../../services/audio/soundProfiles';
import type { FlipMode, LayoutMode, ThemeMode } from '../../types/folio';

export const SettingsPage: React.FC = () => {
  const { prefs, updatePrefs, setTheme } = useFolioPreferences();

  return (
    <div className="min-h-screen bg-[var(--folio-bg)] text-[var(--folio-ink)]">
      <AppHeader primaryLabel="Open Library" primaryTo="/library" />

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="border-b border-[var(--folio-border)] pb-6">
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--folio-bronze-deep)]">
            Preferences
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-[var(--folio-ink)]">
            Settings
          </h1>
          <p className="mt-1.5 text-sm text-[var(--folio-stone)]">
            All preferences are saved locally in IndexedDB and apply immediately.
          </p>
        </div>

        <div className="mt-8 space-y-8">
          {/* 1. Appearance */}
          <section className="rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6">
            <h2 className="font-display text-xl font-semibold text-[var(--folio-ink)]">
              Appearance
            </h2>
            <div className="mt-4 space-y-5">
              <div>
                <p className="text-xs font-medium text-[var(--folio-stone)]">Interface Theme</p>
                <div className="mt-2 inline-flex rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] p-1">
                  {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => void setTheme(mode)}
                      className={`rounded-md px-4 py-1.5 text-xs font-medium capitalize transition ${
                        prefs.theme === mode
                          ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                          : 'text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-[var(--folio-stone)]">
                  Default Book Template
                </p>
                <select
                  aria-label="Default book template"
                  value={prefs.defaultTemplateId}
                  onChange={(e) => void updatePrefs({ defaultTemplateId: e.target.value })}
                  className="mt-1.5 w-full max-w-sm rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3 py-2 text-sm text-[var(--folio-ink)]"
                >
                  {BOOK_TEMPLATES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.category})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="text-xs font-medium text-[var(--folio-stone)]">
                  Quick Reading Atmosphere Preset
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {READING_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={async () => {
                        await setTheme(preset.theme);
                        await updatePrefs({
                          activePreset: preset.id,
                          defaultTemplateId: preset.templateId,
                          defaultSoundProfileId: preset.soundProfileId,
                          defaultLayoutMode: preset.layoutMode,
                        });
                      }}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        prefs.activePreset === preset.id
                          ? 'border-[var(--folio-bronze)] bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                          : 'border-[var(--folio-border)] bg-[var(--folio-bg)] text-[var(--folio-ink)]'
                      }`}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 2. Reading */}
          <section className="rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6">
            <h2 className="font-display text-xl font-semibold text-[var(--folio-ink)]">Reading</h2>
            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="default-layout"
                  className="block text-xs font-medium text-[var(--folio-stone)]"
                >
                  Default Page Layout
                </label>
                <select
                  id="default-layout"
                  value={prefs.defaultLayoutMode}
                  onChange={(e) =>
                    void updatePrefs({ defaultLayoutMode: e.target.value as LayoutMode })
                  }
                  className="mt-1.5 w-full rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3 py-2 text-sm text-[var(--folio-ink)]"
                >
                  <option value="auto">Automatic (Two-page desktop, Single mobile)</option>
                  <option value="double">Two-Page Spread</option>
                  <option value="single">Single Page</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="default-flip"
                  className="block text-xs font-medium text-[var(--folio-stone)]"
                >
                  Default Page Turn Interaction
                </label>
                <select
                  id="default-flip"
                  value={prefs.defaultFlipMode}
                  onChange={(e) =>
                    void updatePrefs({ defaultFlipMode: e.target.value as FlipMode })
                  }
                  className="mt-1.5 w-full rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3 py-2 text-sm text-[var(--folio-ink)]"
                >
                  <option value="realistic">Realistic 3D Page Curl</option>
                  <option value="smooth">Smooth Spread</option>
                  <option value="minimal">Minimal</option>
                  <option value="instant">Instant</option>
                </select>
              </div>
            </div>
          </section>

          {/* 3. Sound */}
          <section className="rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6">
            <h2 className="font-display text-xl font-semibold text-[var(--folio-ink)]">Sound</h2>
            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="default-sound"
                  className="block text-xs font-medium text-[var(--folio-stone)]"
                >
                  Default Sound Profile
                </label>
                <select
                  id="default-sound"
                  value={prefs.defaultSoundProfileId}
                  onChange={(e) => void updatePrefs({ defaultSoundProfileId: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3 py-2 text-sm text-[var(--folio-ink)]"
                >
                  <option value="silent">Silent</option>
                  {SOUND_PROFILES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.family})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="settings-volume"
                  className="block text-xs font-medium text-[var(--folio-stone)]"
                >
                  Default Volume ({Math.round(prefs.defaultVolume * 100)}%)
                </label>
                <input
                  id="settings-volume"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={prefs.defaultVolume}
                  onChange={(e) =>
                    void updatePrefs({ defaultVolume: parseFloat(e.target.value) })
                  }
                  className="mt-3 w-full accent-[var(--folio-bronze)]"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-2 text-sm text-[var(--folio-ink)]">
                <input
                  type="checkbox"
                  checked={prefs.globalMute}
                  onChange={(e) => void updatePrefs({ globalMute: e.target.checked })}
                  className="h-4 w-4 accent-[var(--folio-bronze)]"
                />
                Mute all page-turn sounds globally
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-[var(--folio-ink)]">
                <input
                  type="checkbox"
                  checked={prefs.soundDirectionVariation}
                  onChange={(e) =>
                    void updatePrefs({ soundDirectionVariation: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--folio-bronze)]"
                />
                Subtle forward / backward tonal variation
              </label>
            </div>
          </section>

          {/* 4. Accessibility & General */}
          <section className="rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6">
            <h2 className="font-display text-xl font-semibold text-[var(--folio-ink)]">
              Accessibility &amp; General
            </h2>
            <div className="mt-4 space-y-3">
              <label className="flex items-center gap-2.5 text-sm text-[var(--folio-ink)]">
                <input
                  type="checkbox"
                  checked={prefs.reducedMotionOverride}
                  onChange={(e) => void updatePrefs({ reducedMotionOverride: e.target.checked })}
                  className="h-4 w-4 accent-[var(--folio-bronze)]"
                />
                Always prefer reduced-motion spread transitions (disables 3D curl)
              </label>
              <label className="flex items-center gap-2.5 text-sm text-[var(--folio-ink)]">
                <input
                  type="checkbox"
                  checked={prefs.ocrOptIn}
                  onChange={(e) => void updatePrefs({ ocrOptIn: e.target.checked })}
                  className="h-4 w-4 accent-[var(--folio-bronze)]"
                />
                Enable optional on-device OCR tools for scanned PDFs
              </label>
            </div>
          </section>

          {/* 5. Storage & Privacy + About */}
          <section className="grid gap-5 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6">
              <h2 className="font-display text-xl font-semibold text-[var(--folio-ink)]">
                Storage &amp; Privacy
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[var(--folio-stone)]">
                Inspect browser storage usage, request persistent storage, or export/restore a
                portable backup archive.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  to="/privacy-storage"
                  className="rounded-lg bg-[var(--folio-ink)] px-3.5 py-2 text-xs font-medium text-[var(--folio-bg)]"
                >
                  Open Storage &amp; Privacy
                </Link>
                <Link
                  to="/backup/import"
                  className="rounded-lg border border-[var(--folio-border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--folio-ink)]"
                >
                  Restore Backup
                </Link>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6">
              <h2 className="font-display text-xl font-semibold text-[var(--folio-ink)]">
                About &amp; App Install
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[var(--folio-stone)]">
                Folio 1.0 · Local-first PDF digital book studio. Install for offline launch after
                initial load.
              </p>
              <div className="mt-4">
                <PWAInstallButton />
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
