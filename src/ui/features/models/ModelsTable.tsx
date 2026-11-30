import { Link } from 'react-router-dom';
import type { ModelSummary } from '../../../ports/repositories/ModelRepository';
import { he } from '../../i18n/he';
import { formatDateTime } from '../../lib/format';
import { routes } from '../../routes';
import { modelStatusLabel } from '../labels';
import { QuickStartButton } from '../timeEntries/TimerBar';
import { WorkHours } from '../timeEntries/WorkPeriodFilter';
import type { WorkTotals } from '../../../application/UseCases';

const c = he.models.columns;

/**
 * Model list (docs/02-ui-spec.md §5), with ▶ to start the timer on a model that is not archived (D-21).
 * `workMinutes` adds the hours column (D-44): null while loading; undefined – no column.
 */
export const ModelsTable = ({
  models,
  showClient = true,
  workMinutes,
}: {
  models: readonly ModelSummary[];
  showClient?: boolean;
  workMinutes?: WorkTotals | null;
}) => (
  <div className="table-scroll">
  <table className="table">
    <thead>
      <tr>
        <th scope="col">{c.name}</th>
        <th scope="col">{c.number}</th>
        {showClient && <th scope="col">{c.client}</th>}
        <th scope="col">{c.season}</th>
        <th scope="col">{c.type}</th>
        <th scope="col">{c.status}</th>
        <th scope="col">{c.updated}</th>
        {workMinutes !== undefined && (
          <th scope="col" title={he.workTime.hint}>
            {he.workTime.column}
          </th>
        )}
      </tr>
    </thead>
    <tbody>
      {models.map((model) => (
        <tr key={model.id}>
          <td>
            {model.archivedAt === null && <QuickStartButton modelId={model.id} name={model.name} />}
            <Link to={routes.modelCard(model.id)}>{model.name}</Link>
            {model.archivedAt !== null && <span className="badge">{he.models.archived}</span>}
          </td>
          <td>
            <bdi dir="ltr">{model.modelNumber ?? ''}</bdi>
          </td>
          {showClient && <td>{model.clientName}</td>}
          <td>{model.seasonName}</td>
          <td>{model.modelTypeName}</td>
          <td>{modelStatusLabel(model.status)}</td>
          <td>
            <bdi dir="ltr">{formatDateTime(model.updatedAt)}</bdi>
          </td>
          {workMinutes !== undefined && (
            <td>
              <WorkHours minutes={workMinutes?.byModel[model.id]} loading={workMinutes === null} />
            </td>
          )}
        </tr>
      ))}
    </tbody>
  </table>
  </div>
);
