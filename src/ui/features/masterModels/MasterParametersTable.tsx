import type { MasterParameterView } from '../../../application/UseCases';
import { formatMeasurement } from '../../../domain/grading/precision';
import { he } from '../../i18n/he';
import { methodLabel, ruleSummary } from '../parameters/gradingMessages';

const t = he.masterModels;

/** Parameters of a master with their rules – read only (D-17). */
export const MasterParametersTable = ({
  parameters,
  sizeLabels,
}: {
  parameters: readonly MasterParameterView[];
  sizeLabels: Readonly<Record<string, string>>;
}) => {
  if (parameters.length === 0) return <p className="muted">{t.noParameters}</p>;
  const labelOf = (sizeId: string) => sizeLabels[sizeId] ?? '?';
  return (
    <table className="table">
      <thead>
        <tr>
          <th scope="col">{t.parameterColumns.letter}</th>
          <th scope="col">{t.parameterColumns.name}</th>
          <th scope="col">{t.parameterColumns.baseValue}</th>
          <th scope="col">{t.parameterColumns.method}</th>
          <th scope="col">{t.parameterColumns.rules}</th>
        </tr>
      </thead>
      <tbody>
        {parameters.map((p) => {
          const rows = p.gradingMethod === 'range' ? p.ranges : p.gradingMethod === 'manual' ? p.manual : [];
          return (
            <tr key={p.id}>
              <td>
                <bdi dir="ltr" className="parameter-letter">
                  {p.letter}
                </bdi>
              </td>
              <td>{p.name}</td>
              <td>
                <bdi dir="ltr">{p.baseValue === null ? he.app.none : formatMeasurement(p.baseValue)}</bdi>
              </td>
              <td>{methodLabel(p.gradingMethod)}</td>
              <td>
                <bdi dir="ltr">{ruleSummary(p.gradingMethod, p.fixedIncrement, rows, labelOf, p.gradingMethod === 'manual' ? '→' : '–')}</bdi>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};
