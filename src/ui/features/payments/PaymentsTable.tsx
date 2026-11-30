import type { PaymentItem } from '../../../application/UseCases';
import { isOutstanding } from '../../../domain/payments/Payment';
import { he } from '../../i18n/he';
import { formatDate, formatMonth } from '../../lib/format';
import { billingStageLabel, formatMoney, paymentStatusLabel } from '../labels';

const t = he.payments;

export interface PaymentActions {
  readonly busy: boolean;
  readonly canOpen: boolean;
  readonly canAttach: boolean;
  readonly onEdit: (payment: PaymentItem) => void;
  readonly onMarkPaid: (payment: PaymentItem) => void;
  readonly onCancel: (payment: PaymentItem) => void;
  readonly onDelete: (payment: PaymentItem) => void;
  readonly onOpenDocument: (payment: PaymentItem) => void;
  readonly onAttachDocument: (payment: PaymentItem) => void;
  readonly onRemoveDocument: (payment: PaymentItem) => void;
}

const label = (p: PaymentItem) =>
  `${p.modelName ?? p.clientName} – ${billingStageLabel(p.billingStage)}${p.billingMonth ? ` ${formatMonth(p.billingMonth)}` : ''}`;

/** Which reference columns to show: all (payments screen), season and model (client card), none (model tab). */
export type PaymentRefs = 'all' | 'seasonModel' | 'none';

/**
 * Charges table (docs/02-ui-spec.md §10). "Overdue" is shown in text as well as colour (D-22).
 * The month column appears when a listed charge has a month (D-42).
 */
export const PaymentsTable = ({ payments, refs, actions }: { payments: readonly PaymentItem[]; refs: PaymentRefs; actions: PaymentActions }) => {
  const showClient = refs === 'all';
  const showRefs = refs !== 'none';
  const showMonth = payments.some((p) => p.billingMonth !== null);
  return (
    <table className="table payments-table">
      <thead>
        <tr>
          {showClient && <th scope="col">{t.columns.client}</th>}
          {showRefs && <th scope="col">{t.columns.season}</th>}
          {showRefs && <th scope="col">{t.columns.model}</th>}
          <th scope="col">{t.columns.stage}</th>
          {showMonth && <th scope="col">{t.columns.month}</th>}
          <th scope="col">{t.columns.amount}</th>
          <th scope="col">{t.columns.chargeDate}</th>
          <th scope="col">{t.columns.dueDate}</th>
          <th scope="col">{t.columns.paidDate}</th>
          <th scope="col">{t.columns.status}</th>
          <th scope="col">{t.columns.document}</th>
          <th scope="col">{t.columns.actions}</th>
        </tr>
      </thead>
      <tbody>
        {payments.map((p) => {
          const name = label(p);
          const hasDocument = p.accountingDocFile !== null || p.accountingDocUrl !== null;
          return (
            <tr key={p.id} className={p.overdue ? 'row--overdue' : p.status === 'cancelled' ? 'row--excluded' : undefined}>
              {showClient && <td>{p.clientName}</td>}
              {showRefs && <td>{p.seasonName ?? he.app.none}</td>}
              {showRefs && <td>{p.modelName ?? he.app.none}</td>}
              <td>{billingStageLabel(p.billingStage)}</td>
              {showMonth && (
                <td>
                  <bdi dir="ltr">{formatMonth(p.billingMonth)}</bdi>
                </td>
              )}
              <td>
                <bdi dir="ltr">{formatMoney(p.amountMinor, p.currency)}</bdi>
              </td>
              <td>
                <bdi dir="ltr">{formatDate(p.chargeDate)}</bdi>
              </td>
              <td>
                <bdi dir="ltr">{formatDate(p.dueDate)}</bdi>
              </td>
              <td>
                <bdi dir="ltr">{formatDate(p.paidDate)}</bdi>
              </td>
              <td>
                {paymentStatusLabel(p.status)}
                {p.overdue && p.status !== 'overdue' && (
                  <span className="badge badge--missing" title={t.overdueHint}>
                    {t.overdueBadge}
                  </span>
                )}
              </td>
              <td>
                {p.accountingDocNumber && <bdi dir="ltr">{p.accountingDocNumber}</bdi>}
                {p.accountingDocFile && (
                  <>
                    {' '}
                    <bdi className="muted">{p.accountingDocFile.displayName}</bdi>
                  </>
                )}
              </td>
              <td className="actions" aria-label={`${t.actionsLabel}: ${name}`}>
                <button type="button" className="button button--ghost button--small" onClick={() => actions.onEdit(p)} disabled={actions.busy} aria-label={`${t.edit}: ${name}`}>
                  {t.edit}
                </button>
                {isOutstanding(p) && (
                  <button type="button" className="button button--secondary button--small" onClick={() => actions.onMarkPaid(p)} disabled={actions.busy} aria-label={`${t.markPaid}: ${name}`}>
                    {t.markPaid}
                  </button>
                )}
                {actions.canOpen && hasDocument && (
                  <button type="button" className="button button--ghost button--small" onClick={() => actions.onOpenDocument(p)} disabled={actions.busy} aria-label={`${t.openDocument}: ${name}`}>
                    {t.openDocument}
                  </button>
                )}
                {actions.canAttach && (
                  <button type="button" className="button button--ghost button--small" onClick={() => actions.onAttachDocument(p)} disabled={actions.busy} aria-label={`${t.attachDocument}: ${name}`}>
                    {t.attachDocument}
                  </button>
                )}
                {p.accountingDocFile && (
                  <button type="button" className="button button--ghost button--small" onClick={() => actions.onRemoveDocument(p)} disabled={actions.busy} aria-label={`${t.removeDocument}: ${name}`}>
                    {t.removeDocument}
                  </button>
                )}
                {isOutstanding(p) && (
                  <button type="button" className="button button--ghost button--small" onClick={() => actions.onCancel(p)} disabled={actions.busy} aria-label={`${t.cancel}: ${name}`}>
                    {t.cancel}
                  </button>
                )}
                <button type="button" className="button button--ghost button--small" onClick={() => actions.onDelete(p)} disabled={actions.busy} aria-label={`${t.delete}: ${name}`}>
                  {t.delete}
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};
