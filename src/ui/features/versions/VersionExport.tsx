import { useState } from 'react';
import type { VersionSummary } from '../../../ports/repositories/VersionRepository';
import { EXPORT_FORMATS, type ExportFormat, type ExportKind } from '../../../domain/export/exportTable';
import { SelectField } from '../../components/FormFields';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { useSubmit } from '../../lib/useSubmit';
import { useCapabilities, useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';

const t = he.versions.export;

/**
 * Export of a saved version (D-11): sample = base size only, production = every size; PDF or Excel,
 * through the "Save as" dialog. Shown only where the runtime can save files (canExportFile).
 */
export const VersionExport = ({ version }: { version: VersionSummary }) => {
  const useCases = useUseCases();
  const capabilities = useCapabilities();
  const toast = useToast();
  const action = useSubmit();
  const [format, setFormat] = useState<ExportFormat>('pdf');
  if (!capabilities.canExportFile) return null;

  const run = async (kind: ExportKind) => {
    const fileName = fill(t.fileName, { model: version.modelNameSnapshot, number: version.versionNumber, kind: t.kinds[kind] });
    const result = await action.submit(() => useCases.versions.export(version.id, { kind, format, fileName }));
    if (result?.ok && result.value.saved) toast(t.saved);
  };

  return (
    <section className="panel" aria-label={t.title}>
      <h3>{t.title}</h3>
      <p className="field-hint">{t.hint}</p>
      <SelectField
        label={t.format}
        value={format}
        onChange={(value) => setFormat(value as ExportFormat)}
        options={EXPORT_FORMATS.map((f) => ({ value: f, label: t.formats[f] }))}
      />
      <div className="form-actions">
        <button type="button" className="button" onClick={() => void run('sample')} disabled={action.submitting}>
          {t.sample}
        </button>
        <button type="button" className="button" onClick={() => void run('production')} disabled={action.submitting}>
          {t.production}
        </button>
      </div>
      {action.error && (
        <p className="form-error" role="alert">
          {errorMessage(action.error)}
        </p>
      )}
    </section>
  );
};
