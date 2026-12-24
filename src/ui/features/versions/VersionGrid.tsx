import type { VersionDetail } from '../../../application/UseCases';
import { formatMeasurement } from '../../../domain/grading/precision';
import { he } from '../../i18n/he';
import { CorrectionIcon } from '../corrections/CorrectionLegend';
import { correctionTypeLabel, fill } from '../labels';

const t = he.workingTable;

/**
 * A version as a read-only table, in the working table's layout (docs/02-ui-spec.md §8.8): like the export (D-11,
 * 2026-12-24) – parameters on the left, sizes from the smallest on the left; the area is LTR, the Hebrew cells RTL.
 */
export const VersionGrid = ({ detail }: { detail: VersionDetail }) => {
  const byKey = new Map(detail.values.map((v) => [`${v.sourceModelParameterId}|${v.sizeId}`, v]));
  const baseSizeId = detail.version.baseSizeId;
  return (
    <div className="working-table-wrap" dir="ltr">
      <table className="working-table">
        <thead>
          <tr>
            <th scope="col" dir="rtl">
              {t.parameterColumn}
            </th>
            {detail.sizes.map((s) => (
              <th key={s.sizeId} scope="col" className={s.sizeId === baseSizeId ? 'column--base' : undefined}>
                <bdi dir="ltr">{s.label}</bdi>
                {s.sizeId === baseSizeId && <span className="visually-hidden"> ({t.baseColumn})</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {detail.parameters.map((p) => (
            <tr key={p.id}>
              <th scope="row" dir="rtl">
                <bdi dir="ltr" className="parameter-letter">
                  {p.letter}
                </bdi>{' '}
                {p.name}
              </th>
              {detail.sizes.map((s) => {
                const v = byKey.get(`${p.id}|${s.sizeId}`);
                const classes = ['cell', s.sizeId === baseSizeId ? 'column--base' : '', v?.correctionType ? `cell--${v.correctionType}` : ''];
                const mark = v?.correctionType ? ` – ${correctionTypeLabel(v.correctionType)}${v.correctionNote ? `: ${v.correctionNote}` : ''}` : '';
                return (
                  <td
                    key={s.sizeId}
                    className={classes.filter(Boolean).join(' ')}
                    aria-label={`${fill(t.cellLabel, { letter: p.letter, size: s.label })}: ${v ? formatMeasurement(v.value) : t.emptyCell}${mark}`}
                    title={v?.correctionNote ?? undefined}
                  >
                    <bdi dir="ltr">{v ? formatMeasurement(v.value) : '–'}</bdi>
                    {v?.correctionType && <CorrectionIcon type={v.correctionType} />}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
