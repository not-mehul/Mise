// @capacitor-community/keep-awake in the harness build (vite.config.ts):
// records whether the screen would be kept on (see state.ts).

import { phone } from './state';

export const KeepAwake = {
  async keepAwake(): Promise<void> {
    phone().awake = true;
  },
  async allowSleep(): Promise<void> {
    phone().awake = false;
  },
  async isSupported(): Promise<{ isSupported: boolean }> {
    return { isSupported: true };
  },
  async isKeptAwake(): Promise<{ isKeptAwake: boolean }> {
    return { isKeptAwake: phone().awake };
  },
};
