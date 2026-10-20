/** Context holds ids and codes only – never note contents or full financial data (docs/00-architecture.md §13). */
export type LogContext = Readonly<Record<string, string | number | boolean | null>>;

export interface Logger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
}
