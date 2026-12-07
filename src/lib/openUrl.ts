import { openUrl as tauriOpenUrl } from '@tauri-apps/plugin-opener';

/** Open a URL in the user's default browser. */
export function openExternalUrl(url: string): void {
  tauriOpenUrl(url).catch(console.error);
}
