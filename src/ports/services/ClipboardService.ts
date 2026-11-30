// D-43: puts a table on the system clipboard, for pasting into the product file. `text` is the plain text
// (SVG code – Illustrator pastes it as vector artwork), `html` the rich version (Word / Excel).
// Locally: the WebView clipboard (capability canCopyToClipboard).

export interface ClipboardContent {
  readonly text: string;
  readonly html: string;
}

export interface ClipboardService {
  write(content: ClipboardContent): Promise<void>;
}
