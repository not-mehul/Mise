// @capacitor/filesystem in the harness build (vite.config.ts): files kept in
// `window.__mise.files`, by "DIRECTORY/path" (see state.ts). Only what Mise uses.

import { phone } from './state';

export enum Directory {
  Documents = 'DOCUMENTS',
  Cache = 'CACHE',
  Data = 'DATA',
}

export enum Encoding {
  UTF8 = 'utf8',
}

const key = (directory: Directory, path: string) => `${directory}/${path.replace(/^\/+/, '')}`;

export const Filesystem = {
  async writeFile(o: { path: string; directory: Directory; data: string; encoding?: Encoding; recursive?: boolean }): Promise<{ uri: string }> {
    const uri = key(o.directory, o.path);
    phone().files.set(uri, { data: o.data, utf8: o.encoding === Encoding.UTF8 });
    return { uri };
  },
  async readdir(o: { path: string; directory: Directory }): Promise<{ files: { name: string; type: 'file' | 'directory' }[] }> {
    const prefix = `${key(o.directory, o.path)}/`;
    const names = [...phone().files.keys()].filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/'));
    if (!names.length) throw new Error('Folder does not exist.');
    return { files: names.map((k) => ({ name: k.slice(prefix.length), type: 'file' as const })) };
  },
  async deleteFile(o: { path: string; directory: Directory }): Promise<void> {
    phone().files.delete(key(o.directory, o.path));
  },
};
