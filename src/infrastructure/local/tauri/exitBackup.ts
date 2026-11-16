import { getCurrentWindow } from '@tauri-apps/api/window';

// D-08: the automatic backup runs when the window closes. Closing waits for it at most MAX_WAIT_MS;
// an unplugged drive or a failure never keeps the program open.

const MAX_WAIT_MS = 20_000;

export const registerExitBackup = async (backup: () => Promise<unknown>): Promise<void> => {
  const window = getCurrentWindow();
  let closing = false;
  await window.onCloseRequested(async (event) => {
    if (closing) return;
    closing = true;
    event.preventDefault();
    await Promise.race([backup().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, MAX_WAIT_MS))]);
    await window.destroy();
  });
};
