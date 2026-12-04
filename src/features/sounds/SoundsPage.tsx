import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX, Check } from 'lucide-react';
import { AppHeader } from '../../components/navigation/AppHeader';
import { SOUND_PROFILES } from '../../services/audio/soundProfiles';
import { audioService } from '../../services/audio/audioService';
import { useFolioPreferences } from '../../hooks/useFolioPreferences';
import { db } from '../../services/storage/db';
import { updateBookSettings } from '../../services/storage/libraryService';
import type { Book, SoundFamily } from '../../types/folio';

const FAMILIES: SoundFamily[] = ['Classic Paper', 'Hardcover', 'Vintage', 'Magazine', 'Ambient'];

export const SoundsPage: React.FC = () => {
  const { prefs, updatePrefs } = useFolioPreferences();
  const [books, setBooks] = useState<Book[]>([]);
  const [targetBookId, setTargetBookId] = useState('');
  const [previewDirection, setPreviewDirection] = useState<'next' | 'prev'>('next');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    db.books.toArray().then((list) => {
      setBooks(list);
      if (list.length > 0 && !targetBookId) {
        setTargetBookId(list[0].id);
      }
    });
  }, [targetBookId]);

  const handlePreview = async (profileId: string) => {
    const ok = await audioService.playTurn({
      profileId,
      volume: prefs.defaultVolume,
      muted: false,
      direction: previewDirection,
      useDirectionVariation: prefs.soundDirectionVariation,
    });
    if (!ok && profileId !== 'silent') {
      setStatusMsg('Click any preview button once to unlock browser audio playback.');
    } else {
      setStatusMsg(null);
    }
  };

  const handleSetDefault = async (profileId: string) => {
    await updatePrefs({ defaultSoundProfileId: profileId });
    setStatusMsg(
      profileId === 'silent'
        ? 'Default page sound set to Silent.'
        : 'Updated default page-turn sound profile.'
    );
  };

  const handleApplyToBook = async (profileId: string) => {
    if (!targetBookId) return;
    await updateBookSettings(targetBookId, { soundProfileId: profileId });
    const title = books.find((b) => b.id === targetBookId)?.title || 'selected book';
    setStatusMsg(`Updated sound profile for "${title}".`);
  };

  return (
    <div className="min-h-screen bg-[var(--folio-bg)] text-[var(--folio-ink)]">
      <AppHeader primaryLabel="Open Library" primaryTo="/library" />

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="border-b border-[var(--folio-border)] pb-6">
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--folio-bronze-deep)]">
            Sound Studio
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-[var(--folio-ink)]">
            Fifteen Offline Page-Turn Profiles
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--folio-stone)]">
            All paper acoustics are synthesized locally using Web Audio API—working offline without
            streaming external audio files.
          </p>
        </div>

        {/* Global Sound Controls Bar */}
        <section className="mt-6 grid gap-4 rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-5 md:grid-cols-4">
          <div>
            <label htmlFor="sound-volume" className="block text-xs font-medium text-[var(--folio-ink)]">
              Default Volume ({Math.round(prefs.defaultVolume * 100)}%)
            </label>
            <input
              id="sound-volume"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={prefs.defaultVolume}
              onChange={(e) => void updatePrefs({ defaultVolume: parseFloat(e.target.value) })}
              className="mt-2 w-full accent-[var(--folio-bronze)]"
            />
          </div>

          <div className="flex items-center justify-between md:justify-start md:gap-3">
            <span className="text-xs font-medium text-[var(--folio-ink)]">Global Mute</span>
            <button
              type="button"
              onClick={() => void updatePrefs({ globalMute: !prefs.globalMute })}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                prefs.globalMute
                  ? 'border-[var(--folio-bronze)] bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                  : 'border-[var(--folio-border)] bg-[var(--folio-bg)] text-[var(--folio-ink)]'
              }`}
            >
              {prefs.globalMute ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              {prefs.globalMute ? 'Muted' : 'Active'}
            </button>
          </div>

          <div className="flex items-center justify-between md:justify-start md:gap-3">
            <span className="text-xs font-medium text-[var(--folio-ink)]">Direction Pitch</span>
            <button
              type="button"
              onClick={() =>
                void updatePrefs({ soundDirectionVariation: !prefs.soundDirectionVariation })
              }
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                prefs.soundDirectionVariation
                  ? 'border-[var(--folio-bronze)] bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                  : 'border-[var(--folio-border)] bg-[var(--folio-bg)] text-[var(--folio-stone)]'
              }`}
            >
              {prefs.soundDirectionVariation ? 'Forward / Back On' : 'Uniform'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--folio-stone)]">Preview:</span>
            <button
              type="button"
              onClick={() => setPreviewDirection('prev')}
              className={`rounded-md px-2.5 py-1 text-xs ${
                previewDirection === 'prev'
                  ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                  : 'border border-[var(--folio-border)] text-[var(--folio-stone)]'
              }`}
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => setPreviewDirection('next')}
              className={`rounded-md px-2.5 py-1 text-xs ${
                previewDirection === 'next'
                  ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                  : 'border border-[var(--folio-border)] text-[var(--folio-stone)]'
              }`}
            >
              Forward
            </button>
          </div>
        </section>

        {books.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
            <label htmlFor="sound-target-book" className="text-[var(--folio-stone)]">
              Apply directly to book:
            </label>
            <select
              id="sound-target-book"
              value={targetBookId}
              onChange={(e) => setTargetBookId(e.target.value)}
              className="rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-surface)] px-3 py-1.5 text-xs text-[var(--folio-ink)]"
            >
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          </div>
        )}

        {statusMsg && (
          <p
            role="status"
            className="mt-4 rounded-lg border border-[var(--folio-border)] bg-[var(--folio-surface)] px-4 py-2.5 text-xs text-[var(--folio-ink)]"
          >
            {statusMsg}
          </p>
        )}

        {/* Silent Option */}
        <div className="mt-6 flex items-center justify-between rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-4">
          <div>
            <p className="text-sm font-medium text-[var(--folio-ink)]">Silent Mode</p>
            <p className="text-xs text-[var(--folio-stone)]">
              No audio playback during page turns. Ideal for libraries or late-night study.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSetDefault('silent')}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium ${
              prefs.defaultSoundProfileId === 'silent'
                ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                : 'border border-[var(--folio-border-strong)] text-[var(--folio-ink)]'
            }`}
          >
            {prefs.defaultSoundProfileId === 'silent' ? 'Default: Silent' : 'Use Silent Default'}
          </button>
        </div>

        {/* 5 Sound Families (15 Profiles) */}
        <div className="mt-8 space-y-8">
          {FAMILIES.map((family) => {
            const items = SOUND_PROFILES.filter((p) => p.family === family);
            return (
              <section key={family} aria-labelledby={`family-${family}`}>
                <h2
                  id={`family-${family}`}
                  className="font-display text-xl font-semibold text-[var(--folio-ink)]"
                >
                  {family}
                </h2>
                <div className="mt-3 grid gap-4 md:grid-cols-3">
                  {items.map((profile) => {
                    const isDefault = prefs.defaultSoundProfileId === profile.id;
                    return (
                      <div
                        key={profile.id}
                        className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                          isDefault
                            ? 'border-[var(--folio-bronze)] bg-[var(--folio-surface)]'
                            : 'border-[var(--folio-border)] bg-[var(--folio-surface)]/80'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold text-[var(--folio-ink)]">
                              {profile.name}
                            </h3>
                            <span className="font-mono text-[11px] text-[var(--folio-stone)] tabular-nums">
                              {profile.durationMs} ms
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-[var(--folio-stone)]">
                            {profile.descriptor}
                          </p>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--folio-border)] pt-3">
                          <button
                            type="button"
                            onClick={() => void handlePreview(profile.id)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--folio-ink)] hover:border-[var(--folio-bronze)]"
                          >
                            <Volume2 className="h-3.5 w-3.5 text-[var(--folio-bronze-deep)]" />
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSetDefault(profile.id)}
                            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                              isDefault
                                ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                                : 'border border-[var(--folio-border)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
                            }`}
                          >
                            {isDefault && <Check className="h-3 w-3" />}
                            {isDefault ? 'Default' : 'Set Default'}
                          </button>
                          {targetBookId && (
                            <button
                              type="button"
                              onClick={() => void handleApplyToBook(profile.id)}
                              className="text-xs font-medium text-[var(--folio-bronze-deep)] hover:underline ml-auto"
                            >
                              Apply
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
};
