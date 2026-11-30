import type { Uuid } from '../../shared/ids';
import type { IsoDate, IsoDateTime } from '../../shared/time';
import { cleanText, oneOf, optionalDate, optionalMonth, optionalText, type FieldErrors } from '../common/validation';

// Charges [SYS §22, BP §23]; docs/03-data-model.md §23; BR-21, D-12, D-22, D-42.

export const BILLING_STAGES = ['model_sample', 'corrections_done', 'final_delivery', 'other'] as const;
export type BillingStage = (typeof BILLING_STAGES)[number];

export const PAYMENT_STATUSES = ['open', 'ready_to_bill', 'paid', 'overdue', 'cancelled'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** D-22: shekels (default) or dollars; no VAT. */
export const CURRENCIES = ['ILS', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];

/** D-42: the month a monthly charge covers, YYYY-MM. */
export type BillingMonth = string;

export interface Payment {
  readonly id: Uuid;
  readonly clientId: Uuid;
  readonly seasonId: Uuid | null;
  readonly modelId: Uuid | null;
  readonly billingStage: BillingStage;
  readonly billingMonth: BillingMonth | null;
  /** Agorot / cents – whole numbers only, so sums are exact. */
  readonly amountMinor: number;
  readonly currency: Currency;
  readonly chargeDate: IsoDate | null;
  readonly dueDate: IsoDate | null;
  readonly paidDate: IsoDate | null;
  readonly status: PaymentStatus;
  readonly accountingDocNumber: string | null;
  /** D-12: an external link (http / https). */
  readonly accountingDocUrl: string | null;
  /** D-12: a document file in the workspace (file_references). */
  readonly accountingDocFileId: Uuid | null;
  readonly notes: string | null;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

export interface PaymentInput {
  readonly clientId: string;
  readonly seasonId?: string | null;
  readonly modelId?: string | null;
  readonly billingStage: string;
  /** YYYY-MM (D-42). */
  readonly billingMonth?: string | null;
  /** In shekels / dollars, e.g. 1250.5. */
  readonly amount: number | null;
  readonly currency?: string | null;
  readonly chargeDate?: string | null;
  readonly dueDate?: string | null;
  readonly paidDate?: string | null;
  readonly status?: string | null;
  readonly accountingDocNumber?: string | null;
  readonly accountingDocUrl?: string | null;
  readonly notes?: string | null;
}

export interface PaymentFields {
  readonly clientId: string;
  readonly seasonId: string | null;
  readonly modelId: string | null;
  readonly billingStage: BillingStage;
  readonly billingMonth: BillingMonth | null;
  readonly amountMinor: number;
  readonly currency: Currency;
  readonly chargeDate: IsoDate | null;
  readonly dueDate: IsoDate | null;
  readonly paidDate: IsoDate | null;
  readonly status: PaymentStatus;
  readonly accountingDocNumber: string | null;
  readonly accountingDocUrl: string | null;
  readonly notes: string | null;
}

export const PAYMENT_LIMITS = { docNumber: 100, docUrl: 2000, notes: 2000, maxAmount: 100_000_000 } as const;

/** 1250.5 → 125050. Null for anything that is not a positive amount with at most two decimals. */
export const toMinor = (amount: number): number | null => {
  if (!Number.isFinite(amount) || amount <= 0 || amount > PAYMENT_LIMITS.maxAmount) return null;
  const minor = Math.round(amount * 100);
  return Math.abs(minor - amount * 100) < 1e-6 ? minor : null;
};

export const fromMinor = (minor: number): number => minor / 100;

const isWebUrl = (text: string): boolean => /^https?:\/\/[^\s]+$/i.test(text);

/** Field checks only; the client, season and model references are checked by the use case (BR-21). */
export const validatePaymentInput = (input: PaymentInput): { fields: PaymentFields; errors: FieldErrors } => {
  const errors: FieldErrors = {};
  const clientId = cleanText(input.clientId);
  if (clientId === null) errors['clientId'] = 'required';
  const billingStage = cleanText(input.billingStage);
  if (billingStage === null) errors['billingStage'] = 'required';
  let amountMinor = 0;
  if (input.amount === null) errors['amount'] = 'required';
  else {
    const minor = toMinor(input.amount);
    if (minor === null) errors['amount'] = 'invalid_value';
    else amountMinor = minor;
  }
  const chargeDate = optionalDate(errors, 'chargeDate', input.chargeDate) as IsoDate | null;
  const dueDate = optionalDate(errors, 'dueDate', input.dueDate) as IsoDate | null;
  const paidDate = optionalDate(errors, 'paidDate', input.paidDate) as IsoDate | null;
  if (chargeDate && dueDate && dueDate < chargeDate && errors['dueDate'] === undefined) errors['dueDate'] = 'end_before_start';
  const status = oneOf(errors, 'status', input.status, PAYMENT_STATUSES, 'open');
  if (status === 'paid' && paidDate === null && errors['paidDate'] === undefined) errors['paidDate'] = 'required';
  const accountingDocUrl = optionalText(errors, 'accountingDocUrl', input.accountingDocUrl, PAYMENT_LIMITS.docUrl);
  if (accountingDocUrl !== null && errors['accountingDocUrl'] === undefined && !isWebUrl(accountingDocUrl)) errors['accountingDocUrl'] = 'invalid_value';
  const fields: PaymentFields = {
    clientId: clientId ?? '',
    seasonId: cleanText(input.seasonId),
    modelId: cleanText(input.modelId),
    billingStage: oneOf(errors, 'billingStage', billingStage, BILLING_STAGES, 'model_sample'),
    billingMonth: optionalMonth(errors, 'billingMonth', input.billingMonth),
    amountMinor,
    currency: oneOf(errors, 'currency', input.currency, CURRENCIES, 'ILS'),
    chargeDate,
    dueDate,
    paidDate,
    status,
    accountingDocNumber: optionalText(errors, 'accountingDocNumber', input.accountingDocNumber, PAYMENT_LIMITS.docNumber),
    accountingDocUrl,
    notes: optionalText(errors, 'notes', input.notes, PAYMENT_LIMITS.notes),
  };
  return { fields, errors };
};

/** D-22: overdue when chosen by hand, or when the due date has passed and it is neither paid nor cancelled. */
export const isOverdue = (payment: Pick<Payment, 'status' | 'dueDate'>, today: IsoDate): boolean =>
  payment.status === 'overdue' || (payment.status !== 'paid' && payment.status !== 'cancelled' && payment.dueDate !== null && payment.dueDate < today);

/** Still to be paid: not paid and not cancelled. */
export const isOutstanding = (payment: Pick<Payment, 'status'>): boolean => payment.status !== 'paid' && payment.status !== 'cancelled';

export interface CurrencyTotal {
  readonly currency: Currency;
  readonly amountMinor: number;
  readonly count: number;
}

/** Sums per currency, in CURRENCIES order; currencies without payments are left out. */
export const totalsByCurrency = (payments: readonly Pick<Payment, 'currency' | 'amountMinor'>[]): CurrencyTotal[] =>
  CURRENCIES.map((currency) => {
    const of = payments.filter((p) => p.currency === currency);
    return { currency, amountMinor: of.reduce((sum, p) => sum + p.amountMinor, 0), count: of.length };
  }).filter((t) => t.count > 0);
