// Fakes of Mise's own Android plugins (android/app/src/main/java/…), for the
// harness build only (see state.ts). Each does the least that lets the page
// carry on as it would on a phone, and records what it was asked.

import { WebPlugin } from '@capacitor/core';
import type { TextBlock } from '../../import/photo';
import { phone } from './state';

class Fake extends WebPlugin {
  /** Listeners also go to the shared map, so `window.__mise.share()` can reach them. */
  constructor(private name: string) {
    super();
  }
  override async addListener(event: string, fn: (data: never) => void) {
    const key = `${this.name}:${event}`;
    const set = phone().listeners.get(key) ?? new Set();
    set.add(fn as (data: unknown) => void);
    phone().listeners.set(key, set);
    return { remove: async () => void set.delete(fn as (data: unknown) => void) };
  }
}

class TimerAlarm extends Fake {
  constructor() {
    super('TimerAlarm');
  }
  async prepare() {}
  async schedule(o: { id: number; at: number; title: string; body: string }) {
    phone().alarms.set(o.id, { at: o.at, title: o.title, body: o.body });
  }
  async cancel(o: { id: number }) {
    phone().alarms.delete(o.id);
  }
  async getPending() {
    return {};
  }
}

class ShareIntake extends Fake {
  constructor() {
    super('ShareIntake');
  }
  async getPending() {
    return {};
  }
}

class Launcher extends Fake {
  constructor() {
    super('Launcher');
  }
  async getPending() {
    return {};
  }
  async setGroceries(o: { items: string[] }) {
    phone().widget = o.items;
  }
}

class TextRecognition extends WebPlugin {
  /** Reads the next photo's lines from `window.__mise.ocr`, as one block. */
  async read(): Promise<{ width: number; height: number; blocks: TextBlock[] }> {
    const lines = phone().ocr.shift() ?? [];
    return { width: 1000, height: 1400, blocks: lines.length ? [{ lines }] : [] };
  }
}

class FolderSync extends WebPlugin {
  private at = 0;
  async pick() {
    return { uri: 'content://fake/tree/Sync', name: 'Sync' };
  }
  async release() {}
  async read(o: { file: string; since?: number }) {
    const data = phone().folder.get(o.file);
    if (data === undefined) return {};
    const modified = Number(phone().folder.get(`${o.file}#modified`) ?? 0);
    return modified === o.since ? { modified } : { data, modified };
  }
  async write(o: { file: string; data: string }) {
    const modified = ++this.at;
    phone().folder.set(o.file, o.data);
    phone().folder.set(`${o.file}#modified`, String(modified));
    return { modified };
  }
}

class HandsFree extends Fake {
  constructor() {
    super('HandsFree');
  }
  async start() {
    return { granted: true };
  }
  async stop() {}
}

class VolumeKeys extends Fake {
  constructor() {
    super('VolumeKeys');
  }
  async enable() {}
  async disable() {}
}

export const plugins: Record<string, WebPlugin> = {
  TimerAlarm: new TimerAlarm(),
  ShareIntake: new ShareIntake(),
  Launcher: new Launcher(),
  TextRecognition: new TextRecognition(),
  FolderSync: new FolderSync(),
  HandsFree: new HandsFree(),
  VolumeKeys: new VolumeKeys(),
};
