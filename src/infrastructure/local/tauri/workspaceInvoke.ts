import { invoke } from '@tauri-apps/api/core';
import { AppErrorException, appError } from '../../../shared/AppError';
import type { AppSettingsService } from '../../../ports/services/AppSettingsService';

// Calls a workspace command (src-tauri/src/workspace.rs) with the workspace folder of this computer.
// Rust errors arrive as { code, message } and become AppErrors (FILE_NOT_FOUND / FILE_ERROR).

const toAppError = (cause: unknown): AppErrorException => {
  const { code, message } = (typeof cause === 'object' && cause !== null ? cause : { message: String(cause) }) as { code?: string; message?: string };
  if (code === 'FILE_NOT_FOUND') return new AppErrorException(appError('FILE_NOT_FOUND', message ?? 'file not found'));
  const reason = code === 'WORKSPACE_NOT_FOUND' ? 'workspace_not_found' : code === 'FILE_INVALID_KEY' ? 'file_invalid_key' : 'file_io';
  return new AppErrorException(appError('FILE_ERROR', message ?? 'file error', { reason }));
};

export const workspaceInvoke = async <T>(settings: AppSettingsService, command: string, args: Record<string, unknown> = {}): Promise<T> => {
  const root = (await settings.getDeviceSettings()).workspaceRoot;
  if (root === null) throw new AppErrorException(appError('VALIDATION_FAILED', 'workspace_not_set', { reason: 'workspace_not_set' }));
  try {
    return await invoke<T>(command, { root, ...args });
  } catch (cause) {
    throw toAppError(cause);
  }
};
