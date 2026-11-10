import { useState } from 'react';
import type { ModelSummary } from '../../../ports/repositories/ModelRepository';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { formatDateTime } from '../../lib/format';
import { useUseCases } from '../../ServicesProvider';
import { fill, modelStatusLabel } from '../labels';
import { ModelForm } from './ModelForm';

const f = he.models.fields;

/** AT-03, AT-04: the master (with its version) or the model it was copied from. */
const sourceText = (model: ModelSummary): string => {
  if (model.sourceType === 'master' && model.sourceMasterName !== null) {
    return fill(he.modelSourceDetail.master, { name: model.sourceMasterName, version: model.sourceMasterVersion ?? '' });
  }
  if (model.sourceType === 'duplicate' && model.sourceModelName !== null) return fill(he.modelSourceDetail.duplicate, { name: model.sourceModelName });
  return he.modelSource[model.sourceType];
};

/** Model card → General tab (docs/02-ui-spec.md §8.1). Client, source and sizes are read-only here (sizes tab). */
export const ModelGeneralTab = ({ model, onSaved }: { model: ModelSummary; onSaved: () => void }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <ModelForm
        initial={{
          clientId: model.clientId,
          seasonId: model.seasonId,
          name: model.name,
          modelNumber: model.modelNumber ?? '',
          modelTypeId: model.modelTypeId,
          categoryId: model.categoryId ?? '',
          status: model.status,
          notes: model.notes ?? '',
        }}
        submitLabel={he.app.save}
        onSubmit={(values) => useCases.models.update(model.id, values)}
        onSaved={() => {
          toast(he.models.updated);
          setEditing(false);
          onSaved();
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }

  return (
    <>
      <dl className="details">
        <dt>{f.name}</dt>
        <dd>{model.name}</dd>
        <dt>{f.modelNumber}</dt>
        <dd>
          <bdi dir="ltr">{model.modelNumber ?? he.app.none}</bdi>
        </dd>
        <dt>{f.clientId}</dt>
        <dd>{model.clientName}</dd>
        <dt>{f.seasonId}</dt>
        <dd>{model.seasonName}</dd>
        <dt>{f.status}</dt>
        <dd>{modelStatusLabel(model.status)}</dd>
        <dt>{f.modelTypeId}</dt>
        <dd>{model.modelTypeName}</dd>
        <dt>{f.categoryId}</dt>
        <dd>{model.categoryName ?? he.app.none}</dd>
        <dt>{f.source}</dt>
        <dd>{sourceText(model)}</dd>
        <dt>{f.initialSizeSet}</dt>
        <dd>{model.initialSizeSetName ?? he.app.none}</dd>
        <dt>{f.baseSize}</dt>
        <dd>{model.baseSizeLabel ? <bdi dir="ltr">{model.baseSizeLabel}</bdi> : he.app.none}</dd>
        <dt>{f.sizeRange}</dt>
        <dd>
          {model.firstSizeLabel && model.lastSizeLabel ? (
            <>
              <bdi dir="ltr">{model.firstSizeLabel}</bdi>–<bdi dir="ltr">{model.lastSizeLabel}</bdi>
            </>
          ) : (
            he.app.none
          )}
        </dd>
        <dt>{f.notes}</dt>
        <dd className="pre-line">{model.notes ?? he.app.none}</dd>
        <dt>{f.createdAt}</dt>
        <dd>
          <bdi dir="ltr">{formatDateTime(model.createdAt)}</bdi>
        </dd>
        <dt>{f.updatedAt}</dt>
        <dd>
          <bdi dir="ltr">{formatDateTime(model.updatedAt)}</bdi>
        </dd>
      </dl>
      <button type="button" className="button" onClick={() => setEditing(true)}>
        {he.app.edit}
      </button>
    </>
  );
};
