// The device features cooking mode uses: keeping the screen on, haptics, and
// (Android) the volume keys as next and back. Each falls back quietly where
// the platform can't do it. Adapted from Rosetta's reader.

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { isNative } from './output';

// ─── Chime ──────────────────────────────────────────────────

let audio: AudioContext | null = null;

/** Three short beeps, for a timer ending while Mise is open in a browser (the phone rings through its alarm). */
export function chime(): void {
  const Ctx = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  try {
    audio ??= new Ctx();
    void audio.resume();
    const start = audio.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, start + i * 0.35);
      gain.gain.exponentialRampToValueAtTime(0.3, start + i * 0.35 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.35 + 0.25);
      osc.connect(gain).connect(audio.destination);
      osc.start(start + i * 0.35);
      osc.stop(start + i * 0.35 + 0.3);
    }
  } catch {
    // No sound: the toast and the buzz still show it.
  }
}

// ─── Keep awake ──────────────────────────────────────────────

let wakeLock: { release: () => Promise<void> } | null = null;
let wantAwake = false;

async function requestWebLock(): Promise<void> {
  const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } };
  if (!nav.wakeLock || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await nav.wakeLock.request('screen');
  } catch {
    wakeLock = null;
  }
}

if (typeof document !== 'undefined') {
  // The browser lets a wake lock go when the page is hidden; take it again on return.
  document.addEventListener('visibilitychange', () => {
    if (wantAwake && !isNative && document.visibilityState === 'visible') void requestWebLock();
  });
}

export async function keepAwake(on: boolean): Promise<void> {
  if (on === wantAwake) return;
  wantAwake = on;
  try {
    if (isNative) {
      await (on ? KeepAwake.keepAwake() : KeepAwake.allowSleep());
    } else if (on) {
      await requestWebLock();
    } else {
      await wakeLock?.release();
      wakeLock = null;
    }
  } catch (err) {
    console.warn('Keep awake failed:', err);
  }
}

// ─── Haptics ─────────────────────────────────────────────────

type Vibrating = Navigator & { vibrate?: (pattern: number | number[]) => boolean };

/** A light tick, for turning a page. */
export function tick(): void {
  if (isNative) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
  else (navigator as Vibrating).vibrate?.(8);
}

/** A choice made (a tab, a switch, an option): the lightest tick there is. */
export function selectTick(): void {
  if (isNative) void Haptics.selectionChanged().catch(() => undefined);
  else (navigator as Vibrating).vibrate?.(4);
}

/** Something worth marking done (a recipe cooked, a list cleared). */
export function successTick(): void {
  if (isNative) void Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
  else (navigator as Vibrating).vibrate?.([10, 60, 18]);
}

/** A long buzz, for a timer going off. */
export function buzz(): void {
  if (isNative) void Haptics.vibrate({ duration: 800 }).catch(() => undefined);
  else (navigator as Vibrating).vibrate?.([300, 150, 300]);
}

// ─── Volume keys (Android) ───────────────────────────────────

interface VolumeKeysPlugin {
  enable(): Promise<void>;
  disable(): Promise<void>;
  addListener(event: 'press', fn: (e: { direction: 'up' | 'down' }) => void): Promise<PluginListenerHandle>;
}

const VolumeKeys = registerPlugin<VolumeKeysPlugin>('VolumeKeys');

export const volumeKeysAvailable = Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('VolumeKeys');

/** Turns the volume keys into next and back until the returned function is called. Down is forward. */
export function captureVolumeKeys(onPress: (direction: 1 | -1) => void): () => void {
  if (!volumeKeysAvailable) return () => undefined;
  let handle: PluginListenerHandle | null = null;
  let stopped = false;
  void VolumeKeys.enable().catch(() => undefined);
  void VolumeKeys.addListener('press', (e) => onPress(e.direction === 'down' ? 1 : -1)).then((h) => {
    if (stopped) void h.remove();
    else handle = h;
  });
  return () => {
    stopped = true;
    void handle?.remove();
    void VolumeKeys.disable().catch(() => undefined);
  };
}
