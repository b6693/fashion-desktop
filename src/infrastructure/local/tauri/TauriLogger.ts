import { debug, error, info, warn } from '@tauri-apps/plugin-log';
import type { LogContext, Logger } from '../../../ports/services/Logger';

// Writes through tauri-plugin-log to %LOCALAPPDATA%\com.middatova.app\logs (docs/00-architecture.md §13).
// Logging must never break a use case, so plugin failures are swallowed.

const format = (message: string, context?: LogContext): string =>
  context === undefined ? message : `${message} ${JSON.stringify(context)}`;

const safely = (write: (text: string) => Promise<void>, text: string): void => {
  write(text).catch(() => undefined);
};

export class TauriLogger implements Logger {
  debug(message: string, context?: LogContext): void {
    safely(debug, format(message, context));
  }

  info(message: string, context?: LogContext): void {
    safely(info, format(message, context));
  }

  warn(message: string, context?: LogContext): void {
    safely(warn, format(message, context));
  }

  error(message: string, context?: LogContext): void {
    safely(error, format(message, context));
  }
}
