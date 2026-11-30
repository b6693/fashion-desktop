import { useCallback, useState, type FormEvent } from 'react';
import type { VersionDetail } from '../../../application/UseCases';
import { SelectField, TextAreaField } from '../../components/FormFields';
import { ActionError, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { formatDateTime } from '../../lib/format';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { CorrectionLegend } from '../corrections/CorrectionLegend';
import { TableCopy } from '../tableCopy/TableCopy';
import { fill, versionStatusOptions } from '../labels';
import { VersionExport } from './VersionExport';
import { VersionGrid } from './VersionGrid';

const t = he.versions;

/** One version: its frozen table, status and notes (the only editable fields) and export (docs/02-ui-spec.md §8.8). */
export const VersionView = ({
  versionId,
  fileName,
  onBack,
  onChanged,
}: {
  versionId: string;
  /** The suggested export file name (VersionsTab). */
  fileName: string;
  onBack: () => void;
  onChanged: () => void;
}) => {
  const useCases = useUseCases();
  const load = useCallback(() => useCases.versions.get(versionId), [useCases, versionId]);
  const { state, reload } = useAsyncResult(load);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const detail = state.value;
  const { version } = detail;

  return (
    <section aria-label={fill(t.viewTitle, { number: version.versionNumber })}>
      <div className="toolbar">
        <button type="button" className="button button--secondary" onClick={onBack}>
          {t.back}
        </button>
      </div>
      <h3>{fill(t.viewTitle, { number: version.versionNumber })}</h3>
      <p className="muted">
        {fill(t.meta, { date: formatDateTime(version.createdAt), base: version.baseSizeLabel, count: version.valueCount })}
      </p>
      <VersionFields
        detail={detail}
        onSaved={() => {
          void reload();
          onChanged();
        }}
      />
      <p className="field-hint">{t.readOnly}</p>
      <TableCopy copy={(kind) => useCases.versions.copyTable(version.id, kind)}>
        <VersionGrid detail={detail} />
      </TableCopy>
      {version.correctionCount > 0 && <CorrectionLegend />}
      <VersionExport version={version} fileName={fileName} />
    </section>
  );
};

const VersionFields = ({ detail, onSaved }: { detail: VersionDetail; onSaved: () => void }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const { submitting, error, submit } = useSubmit();
  const [status, setStatus] = useState<string>(detail.version.status);
  const [notes, setNotes] = useState(detail.version.notes ?? '');
  const errors = fieldErrorMessages(error);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await submit(() => useCases.versions.update(detail.version.id, { status, notes }));
    if (result?.ok) {
      toast(t.updated);
      onSaved();
    }
  };

  return (
    <form className="panel" onSubmit={onSubmit} noValidate>
      <SelectField label={t.status} required value={status} onChange={setStatus} options={versionStatusOptions} error={errors['status']} />
      <TextAreaField label={t.notes} value={notes} onChange={setNotes} error={errors['notes']} />
      {error?.code !== 'VALIDATION_FAILED' && <ActionError error={error} />}
      <div className="form-actions">
        <button type="submit" className="button" disabled={submitting}>
          {submitting ? he.app.saving : he.app.save}
        </button>
      </div>
    </form>
  );
};
