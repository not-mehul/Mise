// @capacitor/local-notifications in the harness build (vite.config.ts): always
// allowed, and what is scheduled is kept in `window.__mise.notifications`.

import { phone } from './state';

export const LocalNotifications = {
  async checkPermissions() {
    return { display: 'granted' as const };
  },
  async requestPermissions() {
    return { display: 'granted' as const };
  },
  async createChannel() {},
  async schedule(o: { notifications: { id: number; title: string; body: string; schedule?: { at?: Date } }[] }) {
    for (const n of o.notifications) phone().notifications.push({ id: n.id, title: n.title, body: n.body, at: n.schedule?.at?.getTime() ?? 0 });
    return { notifications: o.notifications.map((n) => ({ id: n.id })) };
  },
  async cancel(o: { notifications: { id: number }[] }) {
    const ids = new Set(o.notifications.map((n) => n.id));
    phone().notifications = phone().notifications.filter((n) => !ids.has(n.id));
  },
  async removeDeliveredNotificationsById() {},
  async addListener() {
    return { remove: async () => undefined };
  },
};
