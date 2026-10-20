import { useState, type FormEvent } from 'react';
import type { Season, SeasonStatus } from '../../../domain/seasons/Season';
import { Dialog } from '../../components/Dialog';
import { SelectField, TextField } from '../../components/FormFields';
import { ActionError } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { seasonStatusOptions } from '../labels';

const t = he.seasons;

/** Form text → year: empty is "no year"; anything else is parsed and validated by the use case. */
const parseYear = (text: string): number | null => (text.trim() === '' ? null : Number(text.trim()));

/** New / edit season of a client (docs/02-ui-spec.md §4). */
export const SeasonFormDialog = ({
  clientId,
  season,
  onClose,
  onSaved,
}: {
  clientId: string;
  season: Season | null;
  onClose: () => void;
  onSaved: (season: Season) => void;
}) => {
  const useCases = useUseCases();
  const { submitting, error, submit } = useSubmit();
  const [name, setName] = useState(season?.name ?? '');
  const [code, setCode] = useState(season?.code ?? '');
  const [year, setYear] = useState(season?.year?.toString() ?? '');
  const [status, setStatus] = useState<SeasonStatus>(season?.status ?? 'active');
  const [startDate, setStartDate] = useState(season?.startDate ?? '');
  const [endDate, setEndDate] = useState(season?.endDate ?? '');

  const errors = fieldErrorMessages(error, { name: he.duplicateMessages.season });

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const input = { name, code, year: parseYear(year), status, startDate, endDate };
    const result = await submit(() => (season ? useCases.seasons.update(season.id, input) : useCases.seasons.create(clientId, input)));
    if (result?.ok) onSaved(result.value);
  };

  return (
    <Dialog title={season ? t.editSeason : t.newSeason} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        <TextField label={t.fields.name} value={name} onChange={setName} required placeholder={t.namePlaceholder} error={errors['name']} />
        <TextField label={t.fields.code} value={code} onChange={setCode} ltr placeholder={t.codePlaceholder} error={errors['code']} />
        <TextField label={t.fields.year} value={year} onChange={setYear} ltr error={errors['year']} />
        <SelectField
          label={t.fields.status}
          value={status}
          onChange={(value) => setStatus(value as SeasonStatus)}
          options={seasonStatusOptions}
          error={errors['status']}
        />
        <TextField label={t.fields.startDate} type="date" value={startDate} onChange={setStartDate} error={errors['startDate']} />
        <TextField label={t.fields.endDate} type="date" value={endDate} onChange={setEndDate} error={errors['endDate']} />
        {error?.code !== 'VALIDATION_FAILED' && <ActionError error={error} />}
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
