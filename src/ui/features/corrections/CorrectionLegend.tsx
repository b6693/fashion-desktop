import { CORRECTION_TYPES, type CorrectionType } from '../../../domain/corrections/Correction';
import { he } from '../../i18n/he';
import { correctionTypeLabel } from '../labels';

/** A mark is shown by colour and by an icon – never by colour alone (.claude/rules/frontend.md). */
export const CORRECTION_ICONS: Readonly<Record<CorrectionType, string>> = {
  factory_deviation: '⚑',
  professional_change: '✦',
};

export const CorrectionIcon = ({ type }: { type: CorrectionType }) => (
  <span className="correction-mark" aria-hidden="true">
    {CORRECTION_ICONS[type]}
  </span>
);

/** Colour legend of the correction marks (docs/02-ui-spec.md §8.7, §8.9). */
export const CorrectionLegend = () => (
  <p className="correction-legend">
    <span>{he.corrections.legend}</span>
    {CORRECTION_TYPES.map((type) => (
      <span key={type} className={`legend-item cell--${type}`}>
        <CorrectionIcon type={type} /> {correctionTypeLabel(type)}
      </span>
    ))}
  </p>
);
