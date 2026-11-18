import { useState } from 'react';
import { WorkspaceSettings } from '../features/files/WorkspaceSettings';
import { LookupManager } from '../features/lookups/LookupManager';
import { DictionaryManager } from '../features/parameters/DictionaryManager';
import { SizeSetsManager } from '../features/sizes/SizeSetsManager';
import { SizesManager } from '../features/sizes/SizesManager';
import { he } from '../i18n/he';

/** Settings (docs/02-ui-spec.md §11): workspace folder (D-09), sizes, size sets, parameter library and value lists (D-25). */
export const SettingsPage = () => {
  // Size labels and activity show inside the sets table – reload it when sizes change.
  const [sizesVersion, setSizesVersion] = useState(0);

  return (
    <section>
      <h1>{he.settings.title}</h1>
      <WorkspaceSettings />
      {/* Sizes and size sets side by side on a wide window, one under the other on a narrow one. */}
      <div className="settings-grid">
        <SizesManager onChanged={() => setSizesVersion((v) => v + 1)} />
        <SizeSetsManager key={sizesVersion} />
      </div>
      <div className="panels">
        <DictionaryManager />
      </div>
      <h2>{he.lookups.title}</h2>
      <div className="panels">
        <LookupManager kind="modelTypes" title={he.lookups.modelTypes} />
        <LookupManager kind="modelCategories" title={he.lookups.modelCategories} />
      </div>
      <p className="muted">{he.settings.otherLater}</p>
    </section>
  );
};
