import { Link } from 'react-router-dom';
import { he } from '../i18n/he';

export interface Crumb {
  readonly label: string;
  readonly to?: string;
}

/** Client › season › model (docs/02-ui-spec.md §0). The separator follows the RTL reading order. */
export const Breadcrumbs = ({ items }: { items: readonly Crumb[] }) => (
  <nav aria-label={he.app.breadcrumbs} className="breadcrumbs">
    <ol>
      {items.map((item, index) => (
        <li key={`${index}-${item.label}`}>
          {item.to && index < items.length - 1 ? <Link to={item.to}>{item.label}</Link> : <span aria-current="page">{item.label}</span>}
        </li>
      ))}
    </ol>
  </nav>
);
