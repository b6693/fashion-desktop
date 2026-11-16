import { useCallback, useState } from 'react';
import type { TimeEntry } from '../../../domain/timeEntries/TimeEntry';
import { ConfirmDialog } from '../../components/Dialog';
import { EmptyView, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { formatDuration, formatLocalDate, formatTime } from '../../lib/format';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill, workTypeLabel } from '../labels';
import { TimeEntryDialog } from './TimeEntryDialog';

const t = he.timeEntries;

/**
 * Model card → Time entries tab (docs/02-ui-spec.md §8.12; BR-22, D-21): the total, the entries (the running
 * one marked "active"), manual add / edit / delete. Start and stop are in the header (TimerButton).
 */
export const TimeEntriesTab = ({ modelId, onChanged }: { modelId: string; onChanged: () => void }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const action = useSubmit();
  const [editing, setEditing] = useState<TimeEntry | 'new' | null>(null);
  const [deleting, setDeleting] = useState<TimeEntry | null>(null);
  const load = useCallback(() => useCases.timeEntries.list(modelId), [useCases, modelId]);
  const { state, reload } = useAsyncResult(load);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const { entries, totalMinutes } = state.value;
  const changed = async (message: string) => {
    toast(message);
    await reload();
    onChanged();
  };

  return (
    <div className="time-entries">
      <div className="toolbar">
        <p className="stat-inline">
          <bdi dir="ltr">{fill(t.total, { duration: formatDuration(totalMinutes) })}</bdi>
        </p>
        <button type="button" className="button button--secondary" onClick={() => setEditing('new')}>
          {t.add}
        </button>
      </div>
      {entries.length === 0 ? (
        <EmptyView message={t.empty} />
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th scope="col">{t.columns.date}</th>
              <th scope="col">{t.columns.start}</th>
              <th scope="col">{t.columns.end}</th>
              <th scope="col">{t.columns.duration}</th>
              <th scope="col">{t.columns.workType}</th>
              <th scope="col">{t.columns.note}</th>
              <th scope="col">{t.columns.actions}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => {
              const name = `${formatLocalDate(e.startedAt)} ${formatTime(e.startedAt)}`;
              return (
                <tr key={e.id} className={e.endedAt === null ? 'row--selected' : undefined}>
                  <td>
                    <bdi dir="ltr">{formatLocalDate(e.startedAt)}</bdi>
                  </td>
                  <td>
                    <bdi dir="ltr">{formatTime(e.startedAt)}</bdi>
                  </td>
                  <td>{e.endedAt === null ? <span className="badge badge--ok">{t.active}</span> : <bdi dir="ltr">{formatTime(e.endedAt)}</bdi>}</td>
                  <td>
                    <bdi dir="ltr">{e.durationMinutes === null ? he.app.none : formatDuration(e.durationMinutes)}</bdi>
                  </td>
                  <td>{workTypeLabel(e.workType)}</td>
                  <td className="pre-line">{e.note ?? ''}</td>
                  <td className="actions">
                    <button type="button" className="button button--ghost button--small" onClick={() => setEditing(e)} aria-label={`${t.edit}: ${name}`}>
                      {t.edit}
                    </button>
                    <button type="button" className="button button--ghost button--small" onClick={() => setDeleting(e)} aria-label={`${t.delete}: ${name}`}>
                      {t.delete}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {editing && (
        <TimeEntryDialog
          modelId={modelId}
          entry={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            void changed(message);
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t.deleteTitle}
          message={t.deleteConfirm}
          confirmLabel={t.delete}
          busy={action.submitting}
          error={action.error ? errorMessage(action.error) : null}
          onCancel={() => {
            setDeleting(null);
            action.clearError();
          }}
          onConfirm={async () => {
            const result = await action.submit(() => useCases.timeEntries.delete(deleting.id));
            if (!result?.ok) return;
            setDeleting(null);
            await changed(t.deleted);
          }}
        />
      )}
    </div>
  );
};
