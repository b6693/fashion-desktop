// Native "open" dialogs (stage 7). A handle is opaque to the business logic – only FileService reads it.

export interface PickFileOptions {
  readonly title: string;
  readonly extensions?: readonly string[];
}

export interface DialogService {
  /** Returns an opaque handle for the chosen file, or null when cancelled. */
  pickFile(options: PickFileOptions): Promise<string | null>;
  pickFolder(title: string): Promise<string | null>;
}
