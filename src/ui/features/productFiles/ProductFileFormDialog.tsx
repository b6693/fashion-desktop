import { useCallback, useState, type FormEvent } from 'react';
import type { ProductFileSummary } from '../../../ports/repositories/ProductFileRepository';
import { ok } from '../../../shared/Result';
import { Dialog } from '../../components/Dialog';
import { SelectField, TextAreaField, TextField } from '../../components/FormFields';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { loadAll } from '../../lib/loadAll';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { productFileStatusOptions } from '../labels';

const t = he.productFiles;

/**
 * New / edit product file (docs/02-ui-spec.md §14, §8.10). The client is fixed once created; from the model tab
 * the client and season come from the model.
 */
export const ProductFileFormDialog = ({
  productFile,
  preset = {},
  onClose,
  onSaved,
}: {
  productFile: ProductFileSummary | null;
  preset?: { readonly clientId?: string; readonly seasonId?: string; readonly fixed?: boolean };
  onClose: () => void;
  onSaved: (saved: ProductFileSummary, message: string) => void;
}) => {
  const useCases = useUseCases();
  const { submitting, error, submit } = useSubmit();
  const [clientId, setClientId] = useState(productFile?.clientId ?? preset.clientId ?? '');
  const [seasonId, setSeasonId] = useState<string>(productFile?.seasonId ?? preset.seasonId ?? '');
  const [name, setName] = useState(productFile?.name ?? '');
  const [status, setStatus] = useState<string>(productFile?.status ?? 'draft');
  const [notes, setNotes] = useState(productFile?.notes ?? '');
  const load = useCallback(
    () => loadAll({ clients: useCases.clients.list(), seasons: clientId ? useCases.seasons.listByClient(clientId) : Promise.resolve(ok([])) }),
    [useCases, clientId],
  );
  const options = useAsyncResult(load).state;
  const opts = options.status === 'success' ? options.value : { clients: [], seasons: [] };
  const errors: Record<string, string> = {
    ...fieldErrorMessages(error, { name: he.duplicateMessages.productFile }),
    ...(error?.details?.['seasonId'] === 'invalid_value' ? { seasonId: t.seasonLocked } : {}),
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const input = { clientId, seasonId, name, status, notes };
    const result = await submit(() => (productFile ? useCases.productFiles.update(productFile.id, input) : useCases.productFiles.create(input)));
    if (result?.ok) onSaved(result.value, productFile ? t.updated : t.created);
  };

  return (
    <Dialog title={productFile ? t.editProductFile : t.newProductFile} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        <SelectField
          label={t.fields.clientId}
          required
          value={clientId}
          onChange={(value) => {
            setClientId(value);
            setSeasonId('');
          }}
          options={opts.clients.map((c) => ({ value: c.id, label: c.name }))}
          placeholder={t.chooseClient}
          error={errors['clientId']}
          disabled={productFile !== null || preset.fixed === true}
        />
        <SelectField
          label={t.fields.seasonId}
          required
          value={seasonId}
          onChange={setSeasonId}
          options={opts.seasons.map((s) => ({ value: s.id, label: s.name }))}
          placeholder={t.chooseSeason}
          error={errors['seasonId']}
          disabled={preset.fixed === true}
        />
        <TextField label={t.fields.name} required value={name} onChange={setName} error={errors['name']} />
        <SelectField label={t.fields.status} required value={status} onChange={setStatus} options={productFileStatusOptions} error={errors['status']} />
        <TextAreaField label={t.fields.notes} value={notes} onChange={setNotes} error={errors['notes']} />
        {error && Object.keys(errors).length === 0 && (
          <p className="form-error" role="alert">
            {errorMessage(error)}
          </p>
        )}
        <div className="dialog-actions">
          <button type="submit" className="button" disabled={submitting}>
            {submitting ? he.app.saving : he.app.save}
          </button>
          <button type="button" className="button button--secondary" onClick={onClose}>
            {he.app.cancel}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
