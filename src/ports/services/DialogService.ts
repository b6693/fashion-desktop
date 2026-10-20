// Interface only. Implemented when a stage first needs a native dialog (stage 7).

export interface PickFileOptions {
  readonly title: string;
  readonly extensions?: readonly string[];
}

export interface DialogService {
  /** Returns an opaque handle for the chosen file, or null when cancelled. */
  pickFile(options: PickFileOptions): Promise<string | null>;
  pickFolder(title: string): Promise<string | null>;
}
