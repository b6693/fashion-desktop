import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import type { ModelSummary } from '../../../ports/repositories/ModelRepository';
import { he } from '../../i18n/he';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { routes } from '../../routes';
import { useUseCases } from '../../ServicesProvider';
import { PaymentsPanel } from './PaymentsPanel';

const t = he.payments;

/**
 * Model card → Payments tab (docs/02-ui-spec.md §8.11): the model's charges; new ones belong to the model.
 * A monthly client is charged on the client card (D-42), so the tab points there.
 */
export const PaymentsTab = ({ model }: { model: ModelSummary }) => {
  const useCases = useUseCases();
  const load = useCallback(() => useCases.clients.get(model.clientId), [useCases, model.clientId]);
  const client = useAsyncResult(load).state;
  const monthly = client.status === 'success' && client.value.billingType === 'monthly';

  return (
    <>
      {monthly && (
        <p className="notice">
          {t.monthlyClient} <Link to={routes.clientCard(model.clientId)}>{t.toClientCard}</Link>
        </p>
      )}
      <PaymentsPanel
        filter={{ modelId: model.id }}
        context={{ clientId: model.clientId, seasonId: model.seasonId, modelId: model.id, fixed: true }}
        refs="none"
        emptyMessage={t.emptyModel}
      />
    </>
  );
};
