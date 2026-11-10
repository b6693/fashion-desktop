import { useCallback } from 'react';
import { ErrorView, LoadingView } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { loadAll } from '../../lib/loadAll';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useUseCases } from '../../ServicesProvider';
import { fill, modelStatusLabel } from '../labels';
import type { ModelFormValues } from './ModelDetailsFields';
import type { WizardSizes } from './WizardSizesStep';
import { SourceCopies, type WizardSource } from './WizardSourceStep';
import type { SourceDefaults } from '../../../application/UseCases';

const f = he.models.fields;

/** Wizard step 5 – what will be created (docs/02-ui-spec.md §7). */
export const WizardSummary = ({
  details,
  source,
  defaults,
  sizes,
}: {
  details: ModelFormValues;
  source: WizardSource;
  defaults: SourceDefaults | null;
  sizes: WizardSizes;
}) => {
  const useCases = useUseCases();
  const load = useCallback(
    () =>
      loadAll({
        client: useCases.clients.get(details.clientId),
        season: useCases.seasons.get(details.seasonId),
        types: useCases.modelTypes.list({ includeInactive: true }),
        allSizes: useCases.sizes.list({ includeInactive: true }),
        sets: useCases.sizeSets.list({ includeInactive: true }),
      }),
    [useCases, details.clientId, details.seasonId],
  );
  const { state, reload } = useAsyncResult(load);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const { client, season, types, allSizes, sets } = state.value;
  const labelOf = new Map<string, string>(allSizes.map((s) => [s.id, s.label]));

  return (
    <dl className="details">
      <dt>{f.clientId}</dt>
      <dd>{client.name}</dd>
      <dt>{f.seasonId}</dt>
      <dd>{season.name}</dd>
      <dt>{f.name}</dt>
      <dd>{details.name}</dd>
      <dt>{f.modelNumber}</dt>
      <dd>
        <bdi dir="ltr">{details.modelNumber || he.app.none}</bdi>
      </dd>
      <dt>{f.modelTypeId}</dt>
      <dd>{types.find((t) => t.id === details.modelTypeId)?.name ?? he.app.none}</dd>
      <dt>{f.status}</dt>
      <dd>{modelStatusLabel(details.status)}</dd>
      <dt>{f.source}</dt>
      <dd>
        {he.modelSource[source.type]}
        {source.type !== 'scratch' && defaults && <SourceCopies defaults={defaults} />}
      </dd>
      <dt>{f.initialSizeSet}</dt>
      <dd>{sets.find((s) => s.id === sizes.sizeSetId)?.name ?? he.app.none}</dd>
      <dt>{he.sizeSets.fields.sizeIds}</dt>
      <dd>
        {fill(he.wizard.sizeCount, { count: sizes.sizeIds.length })}:{' '}
        <span className="size-chips">
          {sizes.sizeIds.map((id) => (
            <bdi key={id} dir="ltr" className={id === sizes.baseSizeId ? 'size-chip size-chip--base' : 'size-chip'}>
              {labelOf.get(id) ?? id}
            </bdi>
          ))}
        </span>
      </dd>
      <dt>{f.baseSize}</dt>
      <dd>
        <bdi dir="ltr">{labelOf.get(sizes.baseSizeId) ?? he.app.none}</bdi>
      </dd>
    </dl>
  );
};
