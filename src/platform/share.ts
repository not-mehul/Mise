import { Share } from '@capacitor/share';

/** Shares plain text through the share sheet. */
export async function shareText(title: string, text: string): Promise<'shared' | 'cancelled'> {
  try {
    await Share.share({ title, text, dialogTitle: title });
    return 'shared';
  } catch {
    return 'cancelled';
  }
}
