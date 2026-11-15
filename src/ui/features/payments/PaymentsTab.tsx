import type { ModelSummary } from '../../../ports/repositories/ModelRepository';
import { he } from '../../i18n/he';
import { PaymentsPanel } from './PaymentsPanel';

/** Model card → Payments tab (docs/02-ui-spec.md §8.11): the model's charges; new ones belong to the model. */
export const PaymentsTab = ({ model }: { model: ModelSummary }) => (
  <PaymentsPanel
    filter={{ modelId: model.id }}
    context={{ clientId: model.clientId, seasonId: model.seasonId, modelId: model.id, fixed: true }}
    showRefs={false}
    emptyMessage={he.payments.emptyModel}
  />
);
