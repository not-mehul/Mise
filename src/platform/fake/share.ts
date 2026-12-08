// @capacitor/share in the harness build (vite.config.ts): records what would
// have gone to the share sheet, files with their contents (see state.ts).

import { phone } from './state';

export const Share = {
  async share(o: { title?: string; text?: string; files?: string[]; dialogTitle?: string }): Promise<{ activityType?: string }> {
    const files = (o.files ?? []).map((uri) => ({ name: uri.split('/').pop() ?? uri, ...(phone().files.get(uri) ?? { data: '', utf8: true }) }));
    phone().shared.push({ title: o.title, text: o.text, files: files.length ? files : undefined });
    return {};
  },
  async canShare(): Promise<{ value: boolean }> {
    return { value: true };
  },
};
