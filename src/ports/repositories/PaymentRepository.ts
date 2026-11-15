import type { Payment } from '../../domain/payments/Payment';

// Charges (docs/03-data-model.md §23, BR-21).

/** A payment with the names of what it belongs to and its document file. */
export interface PaymentSummary extends Payment {
  readonly clientName: string;
  readonly seasonName: string | null;
  readonly modelName: string | null;
  readonly modelNumber: string | null;
  readonly accountingDocFile: { readonly storageKey: string; readonly displayName: string } | null;
}

export interface PaymentListFilter {
  readonly clientId?: string;
  readonly seasonId?: string;
  readonly modelId?: string;
}

export interface PaymentRepository {
  /** Newest first (charge date, then creation). */
  list(filter: PaymentListFilter): Promise<PaymentSummary[]>;
  get(id: string): Promise<PaymentSummary | null>;
  insert(payment: Payment): Promise<void>;
  update(payment: Payment): Promise<void>;
  delete(id: string): Promise<void>;
}
