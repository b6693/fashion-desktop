import { invoke } from '@tauri-apps/api/core';
import { AppErrorException, appError } from '../../../shared/AppError';

// Calls a backup command (src-tauri/src/backup.rs). Rust errors arrive as { code, message } and become
// FILE_ERROR with a reason the UI explains (backup_damaged, backup_too_new…).

const REASONS: Readonly<Record<string, string>> = {
  BACKUP_FOLDER_NOT_FOUND: 'backup_dir_unavailable',
  BACKUP_NOT_A_BACKUP: 'backup_not_a_backup',
  BACKUP_DAMAGED: 'backup_damaged',
  BACKUP_TOO_NEW: 'backup_too_new',
};

export const backupInvoke = async <T>(command: string, args: Record<string, unknown>): Promise<T> => {
  try {
    return await invoke<T>(command, args);
  } catch (cause) {
    const { code, message } = (typeof cause === 'object' && cause !== null ? cause : { message: String(cause) }) as { code?: string; message?: string };
    throw new AppErrorException(appError('FILE_ERROR', message ?? 'backup failed', { reason: REASONS[code ?? ''] ?? 'backup_failed' }));
  }
};
