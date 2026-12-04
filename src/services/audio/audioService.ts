import { getSoundProfileById } from './soundProfiles';
import type { SoundProfileDefinition } from '../../types/folio';

class FolioAudioService {
  private ctx: AudioContext | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private unlocked = false;
  private blockedByPolicy = false;

  public isBlocked(): boolean {
    return this.blockedByPolicy;
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public async unlock(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      this.unlocked = this.ctx.state === 'running';
      this.blockedByPolicy = !this.unlocked;
      return this.unlocked;
    } catch {
      this.blockedByPolicy = true;
      return false;
    }
  }

  private getOrCreateBuffer(
    profile: SoundProfileDefinition,
    direction: 'next' | 'prev',
    variationIndex: number
  ): AudioBuffer | null {
    if (!this.ctx) return null;
    const key = `${profile.id}:${direction}:${variationIndex}`;
    const existing = this.bufferCache.get(key);
    if (existing) return existing;

    const sampleRate = this.ctx.sampleRate;
    const durationSec = profile.durationMs / 1000;
    const length = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    // Deterministic seed per profile + variation so each turn sounds subtly organic
    let seed =
      profile.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) +
      variationIndex * 97 +
      (direction === 'prev' ? 31 : 7);

    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xffffffff) * 2 - 1;
    };

    // Synthesize layered filtered paper noise + crisp leaf flick + optional binding settle thud
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let lastOut = 0;

    const dirPitchFactor = direction === 'prev' ? 0.91 : 1.04;
    const filterAlpha = Math.min(0.92, Math.max(0.08, (profile.baseFreqHz * dirPitchFactor) / (sampleRate * 0.5)));

    for (let i = 0; i < length; i++) {
      const t = i / length;
      const white = rand();

      // Pink-ish noise shaping
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      const pink = (b0 + b1 + b2 + white * 0.1848) * 0.18;

      // Two-stage envelope: initial lift + mid-sweep peak + tail settle
      const liftEnv = Math.sin(Math.min(1, t / 0.22) * Math.PI * 0.5);
      const sweepEnv = Math.pow(Math.sin(t * Math.PI), 0.78);
      const tailEnv = Math.pow(1 - t, 1.35);
      const env = liftEnv * sweepEnv * tailEnv;

      // Band-shaped paper friction
      const filtered = lastOut + filterAlpha * (pink * (1 - profile.crispness * 0.35) + white * profile.crispness * 0.45 - lastOut);
      lastOut = filtered;

      // Subtle low spine settle near end of turn
      const thudPhase = Math.max(0, (t - 0.62) / 0.38);
      const thud =
        profile.thudLevel > 0 && thudPhase > 0
          ? Math.sin(thudPhase * Math.PI * 2.5) * Math.exp(-thudPhase * 5.5) * profile.thudLevel * 0.28
          : 0;

      // Subtle crisp flick transient
      const flick =
        t > 0.15 && t < 0.3
          ? white * Math.sin(((t - 0.15) / 0.15) * Math.PI) * profile.crispness * 0.16
          : 0;

      const warmthGain = 0.65 + profile.warmth * 0.4;
      data[i] = Math.max(-0.95, Math.min(0.95, (filtered * env * warmthGain + flick + thud) * 0.75));
    }

    this.bufferCache.set(key, buffer);
    return buffer;
  }

  public async playTurn(options: {
    profileId: string;
    volume: number;
    muted?: boolean;
    direction?: 'next' | 'prev';
    useDirectionVariation?: boolean;
  }): Promise<boolean> {
    if (options.muted || options.profileId === 'silent' || options.volume <= 0) {
      return false;
    }

    const profile = getSoundProfileById(options.profileId);
    if (!profile) return false;

    const ok = await this.unlock();
    if (!ok || !this.ctx) return false;

    const dir = options.useDirectionVariation === false ? 'next' : options.direction ?? 'next';
    const variation = Math.floor(Date.now() / 120) % 3;
    const buffer = this.getOrCreateBuffer(profile, dir, variation);
    if (!buffer) return false;

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    const gainNode = this.ctx.createGain();
    gainNode.gain.value = Math.max(0, Math.min(1, options.volume));

    source.connect(gainNode);
    gainNode.connect(this.ctx.destination);
    source.start(0);
    return true;
  }
}

export const audioService = new FolioAudioService();
