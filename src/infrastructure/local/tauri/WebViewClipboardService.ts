import type { ClipboardContent, ClipboardService } from '../../../ports/services/ClipboardService';

// D-43: the system clipboard through the WebView's async Clipboard API – no package and no Tauri command.
// Writing needs a user action (a click or Ctrl+C) a moment earlier; the use case calls it right after.

export class WebViewClipboardService implements ClipboardService {
  async write({ text, html }: ClipboardContent): Promise<void> {
    const item = new ClipboardItem({
      'text/plain': new Blob([text], { type: 'text/plain' }),
      'text/html': new Blob([html], { type: 'text/html' }),
    });
    await navigator.clipboard.write([item]);
  }
}
