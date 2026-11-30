import { useCallback, useState } from 'react';
import type { ModelSummary } from '../../../ports/repositories/ModelRepository';
import { useToast } from '../../components/Toast';
import { EmptyView, ErrorView, LoadingView } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { formatDateTime } from '../../lib/format';
import { loadAll } from '../../lib/loadAll';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useUseCases } from '../../ServicesProvider';
import { fill, versionStatusLabel } from '../labels';
import { CreateVersionDialog } from './CreateVersionDialog';
import { VersionView } from './VersionView';

const t = he.versions;

/** The suggested export file name: the model name and number, as in the card heading (2026-11-30). */
const exportFileName = (model: ModelSummary): string =>
  model.modelNumber ? fill(t.export.fileName, { name: model.name, number: model.modelNumber }) : model.name;

/** Model card → Versions tab (docs/02-ui-spec.md §8.8; BR-13): the list, create, open one version. */
export const VersionsTab = ({ model }: { model: ModelSummary }) => {
  const modelId = model.id;
  const useCases = useUseCases();
  const toast = useToast();
  const load = useCallback(() => loadAll({ versions: useCases.versions.list(modelId), table: useCases.workingTable.get(modelId) }), [useCases, modelId]);
  const { state, reload } = useAsyncResult(load);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  if (openId !== null) {
    return <VersionView versionId={openId} fileName={exportFileName(model)} onBack={() => setOpenId(null)} onChanged={() => void reload()} />;
  }
  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const { versions, table } = state.value;
  // D-27: a version needs a calculated, complete table – the use case decides; the button explains.
  const blockedReason = table.cells.length === 0 ? t.emptyNoTable : table.missingCells > 0 ? fill(t.incomplete, { count: table.missingCells }) : null;

  return (
    <section aria-label={t.title}>
      <div className="toolbar">
        <button type="button" className="button" onClick={() => setCreating(true)} disabled={blockedReason !== null}>
          {t.create}
        </button>
        {blockedReason && <span className="muted">{blockedReason}</span>}
      </div>
      {versions.length === 0 ? (
        <EmptyView message={t.empty} />
      ) : (
        <table className="table">
          <thead>
            <tr>
              {(['number', 'status', 'created', 'notes', 'base', 'values', 'corrections', 'actions'] as const).map((c) => (
                <th key={c}>{t.columns[c]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {versions.map((v) => (
              <tr key={v.id}>
                <td>
                  <bdi dir="ltr">{v.versionNumber}</bdi>
                </td>
                <td>{versionStatusLabel(v.status)}</td>
                <td>
                  <bdi dir="ltr">{formatDateTime(v.createdAt)}</bdi>
                </td>
                <td>{v.notes ?? he.app.none}</td>
                <td>
                  <bdi dir="ltr">{v.baseSizeLabel}</bdi>
                </td>
                <td>{v.valueCount}</td>
                <td>{v.correctionCount}</td>
                <td>
                  <button type="button" className="button button--ghost button--small" onClick={() => setOpenId(v.id)}>
                    {t.view}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {creating && (
        <CreateVersionDialog
          modelId={modelId}
          onClose={() => setCreating(false)}
          onCreated={(message) => {
            setCreating(false);
            toast(message);
            void reload();
          }}
        />
      )}
    </section>
  );
};
