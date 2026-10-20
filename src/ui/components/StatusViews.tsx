import type { ReactNode } from 'react';
import type { AppError } from '../../shared/AppError';
import { he } from '../i18n/he';
import { errorMessage } from '../lib/errorMessages';

export const LoadingView = () => (
  <p className="status status--loading" role="status">
    {he.app.loading}
  </p>
);

/** Error state that stays until the user retries (.claude/rules/frontend.md). */
export const ErrorView = ({ error, onRetry, message }: { error: AppError; onRetry?: () => void; message?: string }) => (
  <div className="status status--error" role="alert">
    <p>{message ?? errorMessage(error)}</p>
    <p className="status-reference">
      {he.app.errorReference} <bdi dir="ltr">{error.code}</bdi>
    </p>
    {onRetry && (
      <button type="button" className="button" onClick={onRetry}>
        {he.app.retry}
      </button>
    )}
  </div>
);

/** Empty state with a suggested action. */
export const EmptyView = ({ message, children }: { message: string; children?: ReactNode }) => (
  <div className="empty">
    <p>{message}</p>
    {children}
  </div>
);

/** Inline error for a failed action (stays until the next attempt). */
export const ActionError = ({ error }: { error: AppError | null }) =>
  error === null ? null : (
    <p className="form-error" role="alert">
      {errorMessage(error)}
    </p>
  );
