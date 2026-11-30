import { useCallback, useState } from 'react';
import type { PaymentItem, PaymentListQuery, PaymentView } from '../../../application/UseCases';
import type { CurrencyTotal } from '../../../domain/payments/Payment';
import type { Result } from '../../../shared/Result';
import { ConfirmDialog } from '../../components/Dialog';
import { ActionError, EmptyView, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useCapabilities, useUseCases } from '../../ServicesProvider';
import { formatMoney } from '../labels';
import { PaymentFormDialog, type PaymentContext } from './PaymentFormDialog';
import { PaymentsTable, type PaymentRefs } from './PaymentsTable';

const t = he.payments;
const VIEWS: readonly PaymentView[] = ['all', 'outstanding', 'overdue', 'paid'];

const Totals = ({ label, totals }: { label: string; totals: readonly CurrencyTotal[] }) => (
  <div className="stat-card">
    <span className="stat-value">
      {totals.length === 0 ? (
        <bdi dir="ltr">0</bdi>
      ) : (
        totals.map((x) => (
          <bdi key={x.currency} dir="ltr" className="money-line">
            {formatMoney(x.amountMinor, x.currency)}
          </bdi>
        ))
      )}
    </span>
    <span className="stat-label">{label}</span>
  </div>
);

/**
 * Charges with quick views, totals and actions – the payments screen (§10), the client card (§3) and the model tab (§8.11).
 * `filter` limits the charges; `context` fills the new-charge form; `refs` picks the client / season / model columns.
 */
export const PaymentsPanel = ({
  filter,
  context,
  refs,
  emptyMessage,
}: {
  filter: Omit<PaymentListQuery, 'view'>;
  context: PaymentContext;
  refs: PaymentRefs;
  emptyMessage: string;
}) => {
  const useCases = useUseCases();
  const capabilities = useCapabilities();
  const toast = useToast();
  const action = useSubmit();
  const [view, setView] = useState<PaymentView>('all');
  const [editing, setEditing] = useState<PaymentItem | 'new' | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'delete' | 'cancel'; payment: PaymentItem } | null>(null);
  const { clientId, seasonId, modelId } = filter;

  const load = useCallback(
    () => useCases.payments.list({ ...(clientId ? { clientId } : {}), ...(seasonId ? { seasonId } : {}), ...(modelId ? { modelId } : {}), view }),
    [useCases, clientId, seasonId, modelId, view],
  );
  const { state, reload } = useAsyncResult(load);

  /** `fromDialog`: the use case opens a file dialog, and null means the user cancelled it. */
  const act = async <T,>(work: () => Promise<Result<T>>, message: string, fromDialog = false) => {
    const result = await action.submit(work);
    if (!result?.ok || (fromDialog && result.value === null)) return false;
    toast(message);
    await reload();
    return true;
  };

  const actions = {
    busy: action.submitting,
    canOpen: capabilities.canOpenLocalFile,
    canAttach: capabilities.canPickLocalFile,
    onEdit: (p: PaymentItem) => setEditing(p),
    onMarkPaid: (p: PaymentItem) => void act(() => useCases.payments.markPaid(p.id), t.paidDone),
    onCancel: (p: PaymentItem) => setConfirm({ kind: 'cancel', payment: p }),
    onDelete: (p: PaymentItem) => setConfirm({ kind: 'delete', payment: p }),
    onOpenDocument: (p: PaymentItem) => void action.submit(() => useCases.payments.openDocument(p.id)),
    onAttachDocument: (p: PaymentItem) => void act(() => useCases.payments.attachDocument(p.id), t.documentAttached, true),
    onRemoveDocument: (p: PaymentItem) => void act(() => useCases.payments.removeDocument(p.id), t.documentRemoved),
  };

  return (
    <div className="payments-panel">
      <div className="toolbar">
        <button type="button" className="button" onClick={() => setEditing('new')}>
          {t.newPayment}
        </button>
        <div role="group" aria-label={t.viewsLabel} className="segmented">
          {VIEWS.map((v) => (
            <button key={v} type="button" className={v === view ? 'tab tab--active' : 'tab'} aria-pressed={v === view} onClick={() => setView(v)}>
              {t.views[v]}
            </button>
          ))}
        </div>
      </div>
      {!confirm && <ActionError error={action.error} />}

      {state.status === 'loading' && <LoadingView />}
      {state.status === 'error' && <ErrorView error={state.error} onRetry={reload} />}
      {state.status === 'success' && (
        <>
          <div className="stat-cards" role="group" aria-label={t.totalsLabel}>
            <Totals label={t.totals.outstanding} totals={state.value.totals.outstanding} />
            <Totals label={t.totals.overdue} totals={state.value.totals.overdue} />
            <Totals label={t.totals.paid} totals={state.value.totals.paid} />
          </div>
          {state.value.payments.length === 0 ? (
            <EmptyView message={view === 'all' ? emptyMessage : t.noResults} />
          ) : (
            <PaymentsTable payments={state.value.payments} refs={refs} actions={actions} />
          )}
        </>
      )}

      {editing && (
        <PaymentFormDialog
          payment={editing === 'new' ? null : editing}
          context={context}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            toast(message);
            void reload();
          }}
        />
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm.kind === 'delete' ? t.deleteTitle : t.cancelTitle}
          message={confirm.kind === 'delete' ? t.deleteConfirm : t.cancelConfirm}
          confirmLabel={confirm.kind === 'delete' ? t.delete : t.cancel}
          busy={action.submitting}
          error={action.error ? errorMessage(action.error) : null}
          onCancel={() => {
            setConfirm(null);
            action.clearError();
          }}
          onConfirm={async () => {
            const { kind, payment } = confirm;
            const done = await act(
              () => (kind === 'delete' ? useCases.payments.delete(payment.id) : useCases.payments.cancel(payment.id)),
              kind === 'delete' ? t.deleted : t.cancelled,
            );
            if (done) setConfirm(null);
          }}
        />
      )}
    </div>
  );
};
