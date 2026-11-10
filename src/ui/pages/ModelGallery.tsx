import { Link } from 'react-router-dom';
import { ModelGallery } from '../features/models/ModelGallery';
import { he } from '../i18n/he';
import { routes } from '../routes';

/** Model gallery screen (docs/02-ui-spec.md §6). */
export const ModelGalleryPage = () => (
  <section>
    <h1>{he.gallery.title}</h1>
    <div className="toolbar">
      <Link className="button" to={routes.newModel()}>
        {he.models.newModel}
      </Link>
      <Link className="button button--secondary" to={routes.models()}>
        {he.gallery.toList}
      </Link>
    </div>
    <ModelGallery />
  </section>
);
