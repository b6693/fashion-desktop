import type { AppError } from '../../shared/AppError';
import { he } from '../i18n/he';
import { errorMessage } from '../lib/errorMessages';

// Shown by the composition root before services exist (no router, no ServicesProvider).

export const StartupLoading = () => (
  <main className="startup" role="status">
    <p>{he.app.starting}</p>
  </main>
);

export const StartupError = ({ error }: { error: AppError }) => (
  <main className="startup startup--error" role="alert">
    <h1>{he.app.startupFailedTitle}</h1>
    <p>{errorMessage(error)}</p>
    <p className="status-reference">
      {he.app.errorReference} <bdi dir="ltr">{error.code}</bdi>
    </p>
  </main>
);
