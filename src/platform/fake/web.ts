// How each of Mise's own plugins is registered: on the phone, only its native
// side; in the harness build (`npm run dev`, the browser tests), with the fake
// in plugins.ts as its web side. In the app's build the fake is left out.

export function fakeWeb(name: string): { web?: () => Promise<unknown> } {
  if (import.meta.env.MODE !== 'harness') return {};
  return { web: () => import('./plugins').then((m) => m.plugins[name]) };
}
