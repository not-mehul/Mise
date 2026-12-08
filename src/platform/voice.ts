// Listening for hands-free commands in cooking mode: Android's speech
// recognizer (HandsFreePlugin.java). The microphone is asked for only when
// hands-free is turned on, and is used only while cooking mode is open.

import { registerPlugin } from '@capacitor/core';
import { fakeWeb } from './fake/web';

interface HandsFreePlugin {
  start(options: { lang: string }): Promise<{ granted: boolean }>;
  stop(): Promise<void>;
  addListener(event: 'heard', listener: (e: { texts: string[] }) => void): Promise<{ remove: () => Promise<void> }>;
}

const HandsFree = registerPlugin<HandsFreePlugin>('HandsFree', fakeWeb('HandsFree'));

/** Listens until the returned function is called. `onHeard` gets the recognizer's guesses, best first. */
export async function listen(lang: string, onHeard: (texts: string[]) => void, onRefused: () => void): Promise<() => void> {
  const handle = await HandsFree.addListener('heard', (e) => onHeard(e.texts));
  const { granted } = await HandsFree.start({ lang }).catch(() => ({ granted: false }));
  if (!granted) {
    void handle.remove();
    onRefused();
    return () => undefined;
  }
  return () => {
    void HandsFree.stop().catch(() => undefined);
    void handle.remove();
  };
}
