// The device features cooking mode uses: keeping the screen on, haptics, and
// the volume keys as next and back. Each fails quietly where the phone can't
// do it. Adapted from Rosetta's reader.

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { fakeWeb } from './fake/web';

// ─── Keep awake ──────────────────────────────────────────────

let wantAwake = false;

export async function keepAwake(on: boolean): Promise<void> {
  if (on === wantAwake) return;
  wantAwake = on;
  try {
    await (on ? KeepAwake.keepAwake() : KeepAwake.allowSleep());
  } catch (err) {
    console.warn('Keep awake failed:', err);
  }
}

// ─── Haptics ─────────────────────────────────────────────────

/** A light tick, for turning a page. */
export function tick(): void {
  void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
}

/** A choice made (a tab, a switch, an option): the lightest tick there is. */
export function selectTick(): void {
  void Haptics.selectionChanged().catch(() => undefined);
}

/** Something worth marking done (a recipe cooked, a list cleared). */
export function successTick(): void {
  void Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
}

/** A long buzz, for a timer going off. */
export function buzz(): void {
  void Haptics.vibrate({ duration: 800 }).catch(() => undefined);
}

// ─── Volume keys ───────────────────────────────────

interface VolumeKeysPlugin {
  enable(): Promise<void>;
  disable(): Promise<void>;
  addListener(event: 'press', fn: (e: { direction: 'up' | 'down' }) => void): Promise<PluginListenerHandle>;
}

const VolumeKeys = registerPlugin<VolumeKeysPlugin>('VolumeKeys', fakeWeb('VolumeKeys'));

export const volumeKeysAvailable = Capacitor.isPluginAvailable('VolumeKeys');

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
