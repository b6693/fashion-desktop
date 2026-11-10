import type { ImportTarget } from '../../../application/UseCases';
import { he } from '../../i18n/he';

const t = he.baseTableImport;

/** Import step 1 (2026-11-10): a master or a regular model – the following steps depend on it. */
export const ImportTargetStep = ({ value, onChange }: { value: ImportTarget['type']; onChange: (value: ImportTarget['type']) => void }) => (
  <fieldset className="fieldset">
    <legend>{t.targetLegend}</legend>
    {(['master', 'model'] as const).map((kind) => (
      <label key={kind} className="checkbox">
        <input type="radio" name="import-target" checked={value === kind} onChange={() => onChange(kind)} />
        {t.targets[kind]}
      </label>
    ))}
    <p className="field-hint">{t.targetHints[value]}</p>
  </fieldset>
);
