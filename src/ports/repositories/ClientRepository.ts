import type { Client, ClientStatus } from '../../domain/clients/Client';

/** A client with counts computed by the query (not stored – docs/03-data-model.md §2). */
export interface ClientSummary extends Client {
  readonly seasonCount: number;
  readonly modelCount: number;
  readonly openModelCount: number;
}

export interface ClientListFilter {
  /** Case-insensitive substring of the name. */
  readonly search?: string;
  readonly status?: ClientStatus;
}

export interface ClientRepository {
  list(filter: ClientListFilter): Promise<ClientSummary[]>;
  get(id: string): Promise<ClientSummary | null>;
  /** Exact match, ignoring case (same rule as the UNIQUE index). */
  findByName(name: string): Promise<Client | null>;
  insert(client: Client): Promise<void>;
  update(client: Client): Promise<void>;
  delete(id: string): Promise<void>;
  countActive(): Promise<number>;
}
