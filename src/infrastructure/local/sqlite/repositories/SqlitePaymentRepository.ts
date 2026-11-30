import type { BillingStage, Currency, Payment, PaymentStatus } from '../../../../domain/payments/Payment';
import type { IsoDate } from '../../../../shared/time';
import type { PaymentListFilter, PaymentRepository, PaymentSummary } from '../../../../ports/repositories/PaymentRepository';
import type { SqlExecutor, SqlRow, SqlValue } from '../SqlExecutor';
import { asNumber, asText, asTextOrNull, asTime, asUuid } from './rows';

// Charges (docs/03-data-model.md §23). "Overdue" by due date is calculated by the use case (D-22).

const SUMMARY_SELECT = `
  SELECT p.*, c.name AS client_name, s.name AS season_name, m.name AS model_name, m.model_number AS model_number,
         f.storage_key AS doc_storage_key, f.display_name AS doc_display_name
  FROM payments p
  JOIN clients c ON c.id = p.client_id
  LEFT JOIN seasons s ON s.id = p.season_id
  LEFT JOIN models m ON m.id = p.model_id
  LEFT JOIN file_references f ON f.id = p.accounting_doc_file_id`;

const date = (value: unknown): IsoDate | null => (value === null ? null : (value as IsoDate));
const uuidOrNull = (value: unknown) => (value === null ? null : asUuid(value));

const toPayment = (row: SqlRow): Payment => ({
  id: asUuid(row['id']),
  clientId: asUuid(row['client_id']),
  seasonId: uuidOrNull(row['season_id']),
  modelId: uuidOrNull(row['model_id']),
  billingStage: row['billing_stage'] as BillingStage,
  billingMonth: asTextOrNull(row['billing_month']),
  amountMinor: asNumber(row['amount_minor']),
  currency: row['currency'] as Currency,
  chargeDate: date(row['charge_date']),
  dueDate: date(row['due_date']),
  paidDate: date(row['paid_date']),
  status: row['status'] as PaymentStatus,
  accountingDocNumber: asTextOrNull(row['accounting_doc_number']),
  accountingDocUrl: asTextOrNull(row['accounting_doc_url']),
  accountingDocFileId: uuidOrNull(row['accounting_doc_file_id']),
  notes: asTextOrNull(row['notes']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

const toSummary = (row: SqlRow): PaymentSummary => ({
  ...toPayment(row),
  clientName: asText(row['client_name']),
  seasonName: asTextOrNull(row['season_name']),
  modelName: asTextOrNull(row['model_name']),
  modelNumber: asTextOrNull(row['model_number']),
  accountingDocFile:
    row['doc_storage_key'] === null ? null : { storageKey: asText(row['doc_storage_key']), displayName: asText(row['doc_display_name']) },
});

// Editable columns; id and created_at are fixed.
const params = (p: Payment): SqlValue[] => [
  p.clientId,
  p.seasonId,
  p.modelId,
  p.billingStage,
  p.billingMonth,
  p.amountMinor,
  p.currency,
  p.chargeDate,
  p.dueDate,
  p.paidDate,
  p.status,
  p.accountingDocNumber,
  p.accountingDocUrl,
  p.accountingDocFileId,
  p.notes,
  p.updatedAt,
  p.id,
];

export class SqlitePaymentRepository implements PaymentRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(filter: PaymentListFilter): Promise<PaymentSummary[]> {
    const where: string[] = [];
    const values: SqlValue[] = [];
    if (filter.clientId) {
      where.push('p.client_id = ?');
      values.push(filter.clientId);
    }
    if (filter.seasonId) {
      where.push('p.season_id = ?');
      values.push(filter.seasonId);
    }
    if (filter.modelId) {
      where.push('p.model_id = ?');
      values.push(filter.modelId);
    }
    const sql = `${SUMMARY_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY COALESCE(p.charge_date, substr(p.created_at, 1, 10)) DESC, p.created_at DESC, p.rowid DESC`;
    return (await this.db.select(sql, values)).map(toSummary);
  }

  async get(id: string): Promise<PaymentSummary | null> {
    const [row] = await this.db.select(`${SUMMARY_SELECT} WHERE p.id = ?`, [id]);
    return row ? toSummary(row) : null;
  }

  async insert(p: Payment): Promise<void> {
    await this.db.execute(
      `INSERT INTO payments (client_id, season_id, model_id, billing_stage, billing_month, amount_minor, currency, charge_date, due_date, paid_date,
                             status, accounting_doc_number, accounting_doc_url, accounting_doc_file_id, notes, updated_at, id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...params(p), p.createdAt],
    );
  }

  async update(p: Payment): Promise<void> {
    await this.db.execute(
      `UPDATE payments SET client_id = ?, season_id = ?, model_id = ?, billing_stage = ?, billing_month = ?, amount_minor = ?, currency = ?, charge_date = ?,
                           due_date = ?, paid_date = ?, status = ?, accounting_doc_number = ?, accounting_doc_url = ?,
                           accounting_doc_file_id = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      params(p),
    );
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM payments WHERE id = ?', [id]);
  }
}
