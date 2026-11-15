import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';

// Files as the business logic knows them (docs/00-architecture.md §7.1, docs/03-data-model.md §5, §5א).
// A storage key is relative to the workspace folder with "/" – never an absolute path (D-09).

export const STORAGE_PROVIDERS = ['local'] as const;
export type StorageProvider = (typeof STORAGE_PROVIDERS)[number];

export const FILE_TYPES = ['illustrator', 'image', 'pdf', 'spreadsheet', 'folder', 'other'] as const;
export type FileType = (typeof FILE_TYPES)[number];

export const MODEL_FILE_ROLES = ['illustrator_main', 'cover', 'pdf', 'inspiration', 'attachment', 'import_source'] as const;
export type ModelFileRole = (typeof MODEL_FILE_ROLES)[number];

export interface FileReference {
  readonly id: Uuid;
  readonly storageProvider: StorageProvider;
  readonly storageKey: string;
  readonly displayName: string;
  readonly fileType: FileType;
  readonly mimeType: string | null;
  readonly sizeBytes: number | null;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

export interface ModelFile {
  readonly id: Uuid;
  readonly modelId: Uuid;
  readonly fileReferenceId: Uuid;
  readonly role: ModelFileRole;
  readonly notes: string | null;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

const EXTENSIONS: Readonly<Record<string, { type: FileType; mime: string | null }>> = {
  ai: { type: 'illustrator', mime: 'application/illustrator' },
  eps: { type: 'illustrator', mime: 'application/postscript' },
  png: { type: 'image', mime: 'image/png' },
  jpg: { type: 'image', mime: 'image/jpeg' },
  jpeg: { type: 'image', mime: 'image/jpeg' },
  gif: { type: 'image', mime: 'image/gif' },
  webp: { type: 'image', mime: 'image/webp' },
  pdf: { type: 'pdf', mime: 'application/pdf' },
  xlsx: { type: 'spreadsheet', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  xls: { type: 'spreadsheet', mime: 'application/vnd.ms-excel' },
  csv: { type: 'spreadsheet', mime: 'text/csv' },
};

export const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};

/** Type and MIME type by extension; unknown extensions are "other". */
export const fileKindOf = (name: string): { type: FileType; mime: string | null } => EXTENSIONS[extensionOf(name)] ?? { type: 'other', mime: null };

/** Images that can be shown as a cover (the Rust side reads the same list). */
export const isCoverImage = (name: string): boolean => fileKindOf(name).type === 'image';

/**
 * D-09: a valid local storage key – relative, "/" separated, no empty or "." / ".." parts, no drive
 * letter or ":", no "\" and no Windows characters. The Rust commands check the same again.
 */
export const isValidStorageKey = (key: string): boolean => {
  if (key === '' || key.startsWith('/') || key.includes('\\') || key.includes(':')) return false;
  return key.split('/').every((part) => part !== '' && part !== '.' && part !== '..' && !/[<>"|?*]/.test(part) && ![...part].some((c) => c.charCodeAt(0) < 32));
};

/** "a/b/c.ai" → "a/b"; a key at the workspace root has no parent (""). */
export const parentKey = (key: string): string => key.slice(0, Math.max(0, key.lastIndexOf('/')));

export const fileNameOf = (key: string): string => key.slice(key.lastIndexOf('/') + 1);
