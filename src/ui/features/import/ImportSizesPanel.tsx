import type { BaseTablePreview } from '../../../application/UseCases';
import { he } from '../../i18n/he';
import type { PreviewChoices } from './importState';

const t = he.baseTableImport;

/** Sizes of the file in ascending order: include each, choose the base size (BR-23). */
export const ImportSizesPanel = ({
  preview,
  choices,
  onChange,
  error,
}: {
  preview: BaseTablePreview;
  choices: PreviewChoices;
  onChange: (choices: PreviewChoices) => void;
  error?: string | undefined;
}) => (
  <fieldset className="fieldset">
    <legend>{t.sizesTitle}</legend>
    <p className="field-hint">{t.sizesHint}</p>
    <ul className="import-sizes" aria-label={t.sizesTitle}>
      {preview.table.sizes.map((size) => {
        const included = choices.sizes[size.key] === true;
        const match = preview.sizeMatches[size.key];
        const notes = [
          ...size.issues.map((issue) => t.sizeIssues[issue]),
          ...(match === null || match === undefined ? [t.newSize] : match.isActive ? [] : [t.inactiveSize]),
        ];
        return (
          <li key={size.key} className={included ? 'import-size' : 'import-size import-size--excluded'}>
            <bdi dir="ltr" className="import-size-label">
              {size.label}
            </bdi>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={included}
                aria-label={`${t.include} ${size.label}`}
                onChange={(e) =>
                  onChange({
                    ...choices,
                    sizes: { ...choices.sizes, [size.key]: e.target.checked },
                    baseSizeKey: !e.target.checked && choices.baseSizeKey === size.key ? '' : choices.baseSizeKey,
                  })
                }
              />
              {t.include}
            </label>
            <label className="checkbox">
              <input
                type="radio"
                name="import-base"
                checked={choices.baseSizeKey === size.key}
                disabled={!included}
                aria-label={`${t.base} ${size.label}`}
                onChange={() => onChange({ ...choices, baseSizeKey: size.key })}
              />
              {t.base}
            </label>
            {notes.map((note) => (
              <span key={note} className="badge">
                {note}
              </span>
            ))}
          </li>
        );
      })}
    </ul>
    {error && (
      <p className="field-error" role="alert">
        {error}
      </p>
    )}
  </fieldset>
);
