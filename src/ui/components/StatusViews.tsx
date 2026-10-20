import type { AppError } from '../../shared/AppError';
import { he } from '../i18n/he';
import { errorMessage } from '../lib/errorMessages';

export const LoadingView = () => (
  <p className="status status--loading" role="status">
    {he.app.loading}
  </p>
);

/** Error state that stays until the user retries (.claude/rules/frontend.md). */
export const ErrorView = ({ error, onRetry }: { error: AppError; onRetry?: () => void }) => (
  <div className="status status--error" role="alert">
    <p>{errorMessage(error)}</p>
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
