import { Link } from 'react-router-dom';
import type { Season } from '../../../domain/seasons/Season';
import type { SeasonSummary } from '../../../ports/repositories/SeasonRepository';
import { he } from '../../i18n/he';
import { formatDate } from '../../lib/format';
import { routes } from '../../routes';
import { seasonStatusLabel } from '../labels';

const c = he.seasons.columns;

/** Seasons of a client (docs/02-ui-spec.md §4). */
export const SeasonsTable = ({ seasons, onEdit }: { seasons: readonly SeasonSummary[]; onEdit: (season: Season) => void }) => (
  <table className="table">
    <thead>
      <tr>
        <th scope="col">{c.name}</th>
        <th scope="col">{c.code}</th>
        <th scope="col">{c.year}</th>
        <th scope="col">{c.dates}</th>
        <th scope="col">{c.models}</th>
        <th scope="col">{c.status}</th>
        <th scope="col">
          <span className="visually-hidden">{he.app.edit}</span>
        </th>
      </tr>
    </thead>
    <tbody>
      {seasons.map((season) => (
        <tr key={season.id}>
          <td>
            <Link to={routes.season(season.id)}>{season.name}</Link>
          </td>
          <td>
            <bdi dir="ltr">{season.code ?? ''}</bdi>
          </td>
          <td>
            <bdi dir="ltr">{season.year ?? ''}</bdi>
          </td>
          <td>
            <bdi dir="ltr">{[formatDate(season.startDate), formatDate(season.endDate)].filter(Boolean).join(' – ')}</bdi>
          </td>
          <td>
            <bdi dir="ltr">{season.modelCount}</bdi>
          </td>
          <td>{seasonStatusLabel(season.status)}</td>
          <td>
            <button type="button" className="button button--ghost button--small" onClick={() => onEdit(season)}>
              {he.app.edit}
            </button>
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);
