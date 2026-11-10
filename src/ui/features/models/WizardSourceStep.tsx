import { Link } from 'react-router-dom';
import type { ModelSourceInput } from '../../../domain/models/Model';
import type { SourceDefaults } from '../../../application/UseCases';
import { he } from '../../i18n/he';
import { routes } from '../../routes';
import { useCapabilities } from '../../ServicesProvider';
import type { FieldErrorMessages } from '../../lib/fieldErrors';
import { MasterPicker } from '../masterModels/MasterPicker';
import { fill } from '../labels';
import { ModelGallery } from './ModelGallery';

const t = he.wizard;

export const WIZARD_SOURCE_TYPES = ['scratch', 'master', 'duplicate'] as const;
export type WizardSourceType = (typeof WIZARD_SOURCE_TYPES)[number];

/** The chosen source; `id` = master id or source model id. */
export interface WizardSource {
  readonly type: WizardSourceType;
  readonly id: string;
}

export const toSourceInput = (source: WizardSource): ModelSourceInput =>
  source.type === 'master'
    ? { type: 'master', masterModelId: source.id }
    : source.type === 'duplicate'
      ? { type: 'duplicate', sourceModelId: source.id }
      : { type: 'scratch' };

/** What will be copied from the chosen source, e.g. "3 parameters and 9 rules". */
export const SourceCopies = ({ defaults }: { defaults: SourceDefaults }) => (
  <p className="notice">
    {fill(t.sourceSelected, {
      name: defaults.versionNumber === null ? defaults.name : `${defaults.name} – ${fill(he.masterModels.versionLabel, { number: defaults.versionNumber })}`,
    })}
    . {fill(t.copies, { parameters: defaults.parameterCount, rules: defaults.ruleCount })}.
  </p>
);

/**
 * Wizard step 2 – source (docs/02-ui-spec.md §7): scratch, an active master (D-30) or a model to duplicate
 * from the gallery (D-18: any client and season). Excel import has its own screen (BR-23).
 */
export const WizardSourceStep = ({
  value,
  defaults,
  onChange,
  errors,
}: {
  value: WizardSource;
  defaults: SourceDefaults | null;
  onChange: (value: WizardSource) => void;
  errors: FieldErrorMessages;
}) => {
  const capabilities = useCapabilities();
  return (
    <div className="wizard-source">
      <fieldset className="fieldset">
        <legend>{t.sourceLegend}</legend>
        {WIZARD_SOURCE_TYPES.map((type) => (
          <label key={type} className="checkbox">
            <input type="radio" name="source" checked={value.type === type} onChange={() => onChange({ type, id: '' })} />
            {t.sourceOptions[type]}
          </label>
        ))}
        <p className="field-hint">{t.sourceHints[value.type]}</p>
        {capabilities.canImportFile && (
          <Link className="button button--secondary button--small" to={routes.importBaseTable({ kind: 'model' })}>
            {he.baseTableImport.open}
          </Link>
        )}
      </fieldset>
      {errors['sourceId'] && (
        <p className="field-error" role="alert">
          {errors['sourceId']}
        </p>
      )}
      {defaults && value.id && <SourceCopies defaults={defaults} />}
      {value.type === 'master' && <MasterPicker selectedId={value.id} onPick={(id) => onChange({ type: 'master', id })} />}
      {value.type === 'duplicate' && <ModelGallery selectedId={value.id} onPick={(model) => onChange({ type: 'duplicate', id: model.id })} />}
    </div>
  );
};
