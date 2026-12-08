// ============================================================
// The phone, faked, for `npm run dev` and the browser tests (the "harness"
// build mode, vite.config.ts). Mise is an Android app: in that build the
// native plugins it calls are replaced by these fakes, so the page runs
// the same code a phone runs. Nothing here is in the app's own build.
//
// Tests read and drive it through `window.__mise`:
//   shared        what was sent to the share sheet (text, or files' text)
//   files         files written under Documents and the cache
//   alarms        timer alarms scheduled, by id
//   notifications prep reminders scheduled
//   ocr           the text the "phone" reads in the next photos
//   awake         whether the screen is being kept on
//   share(raw)    shares something to Mise, as another app would
// ============================================================

import type { RawShare } from '../shared';

/** A written file: its text, or its bytes in base64 when it isn't text. */
export interface FakeFile {
  data: string;
  utf8: boolean;
}

export interface SharedItem {
  title?: string;
  text?: string;
  files?: (FakeFile & { name: string })[];
}

export interface FakePhone {
  shared: SharedItem[];
  /** By path: "DOCUMENTS/Mise/mise-2026-12-07.md", "CACHE/recipe.mise". */
  files: Map<string, FakeFile>;
  alarms: Map<number, { at: number; title: string; body: string }>;
  notifications: { id: number; title: string; body: string; at: number }[];
  /** Lines of text read from each photo, in order; a photo past the end reads as nothing. */
  ocr: string[][];
  folder: Map<string, string>;
  widget: string[];
  awake: boolean;
  share: (raw: RawShare) => void;
  listeners: Map<string, Set<(data: unknown) => void>>;
}

declare global {
  interface Window {
    __mise?: FakePhone;
  }
}

export function phone(): FakePhone {
  window.__mise ??= {
    shared: [],
    files: new Map(),
    alarms: new Map(),
    notifications: [],
    ocr: [],
    folder: new Map(),
    widget: [],
    awake: false,
    listeners: new Map(),
    share(raw) {
      for (const fn of this.listeners.get('ShareIntake:shared') ?? []) fn(raw);
    },
  };
  return window.__mise;
}
