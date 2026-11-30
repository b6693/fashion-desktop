import type { BillingType, Client, ClientStatus } from '../../../../domain/clients/Client';
import type { ClientListFilter, ClientRepository, ClientSummary } from '../../../../ports/repositories/ClientRepository';
import type { SqlExecutor, SqlRow, SqlValue } from '../SqlExecutor';
import { asNumber, asText, asTextOrNull, asTime, asUuid, containsPattern } from './rows';

const SUMMARY_SELECT = `
  SELECT c.id, c.name, c.contact_name, c.phone, c.email, c.notes, c.status, c.billing_type, c.created_at, c.updated_at,
         (SELECT COUNT(*) FROM seasons s WHERE s.client_id = c.id) AS season_count,
         (SELECT COUNT(*) FROM models m WHERE m.client_id = c.id) AS model_count,
         (SELECT COUNT(*) FROM models m
           WHERE m.client_id = c.id AND m.archived_at IS NULL AND m.status <> 'completed') AS open_model_count
  FROM clients c`;

const toClient = (row: SqlRow): Client => ({
  id: asUuid(row['id']),
  name: asText(row['name']),
  contactName: asTextOrNull(row['contact_name']),
  phone: asTextOrNull(row['phone']),
  email: asTextOrNull(row['email']),
  notes: asTextOrNull(row['notes']),
  status: row['status'] as ClientStatus,
  billingType: row['billing_type'] as BillingType,
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

const toSummary = (row: SqlRow): ClientSummary => ({
  ...toClient(row),
  seasonCount: asNumber(row['season_count']),
  modelCount: asNumber(row['model_count']),
  openModelCount: asNumber(row['open_model_count']),
});

const params = (c: Client): SqlValue[] => [c.name, c.contactName, c.phone, c.email, c.notes, c.status, c.billingType, c.updatedAt, c.id];

export class SqliteClientRepository implements ClientRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(filter: ClientListFilter): Promise<ClientSummary[]> {
    const where: string[] = [];
    const values: SqlValue[] = [];
    if (filter.status) {
      where.push('c.status = ?');
      values.push(filter.status);
    }
    if (filter.search?.trim()) {
      where.push("c.name LIKE ? ESCAPE '\\'");
      values.push(containsPattern(filter.search.trim()));
    }
    const sql = `${SUMMARY_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY c.name COLLATE NOCASE`;
    return (await this.db.select(sql, values)).map(toSummary);
  }

  async get(id: string): Promise<ClientSummary | null> {
    const [row] = await this.db.select(`${SUMMARY_SELECT} WHERE c.id = ?`, [id]);
    return row ? toSummary(row) : null;
  }

  async findByName(name: string): Promise<Client | null> {
    const [row] = await this.db.select('SELECT * FROM clients WHERE name = ? COLLATE NOCASE', [name.trim()]);
    return row ? toClient(row) : null;
  }

  async insert(c: Client): Promise<void> {
    await this.db.execute(
      `INSERT INTO clients (name, contact_name, phone, email, notes, status, billing_type, updated_at, id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...params(c), c.createdAt],
    );
  }

  async update(c: Client): Promise<void> {
    await this.db.execute(
      `UPDATE clients SET name = ?, contact_name = ?, phone = ?, email = ?, notes = ?, status = ?, billing_type = ?, updated_at = ?
       WHERE id = ?`,
      params(c),
    );
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM clients WHERE id = ?', [id]);
  }

  async countActive(): Promise<number> {
    const [row] = await this.db.select("SELECT COUNT(*) AS n FROM clients WHERE status = 'active'");
    return asNumber(row?.['n'] ?? 0);
  }
}
