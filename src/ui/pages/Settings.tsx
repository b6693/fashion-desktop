import { LookupManager } from '../features/lookups/LookupManager';
import { he } from '../i18n/he';

/** Settings (docs/02-ui-spec.md §11). Stage 1: value lists only (D-25). */
export const SettingsPage = () => (
  <section>
    <h1>{he.settings.title}</h1>
    <h2>{he.lookups.title}</h2>
    <div className="panels">
      <LookupManager kind="modelTypes" title={he.lookups.modelTypes} />
      <LookupManager kind="modelCategories" title={he.lookups.modelCategories} />
    </div>
    <p className="muted">{he.settings.otherLater}</p>
  </section>
);
