import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import { oneOf, optionalText, requireText, type FieldErrors } from '../common/validation';

// Clients [SYS §6, BP §5]; docs/03-data-model.md §2.

export const CLIENT_STATUSES = ['active', 'inactive'] as const;
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

/** D-42: some clients pay a monthly charge instead of charges per model. */
export const BILLING_TYPES = ['per_model', 'monthly'] as const;
export type BillingType = (typeof BILLING_TYPES)[number];

export interface Client {
  readonly id: Uuid;
  readonly name: string;
  readonly contactName: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly notes: string | null;
  readonly status: ClientStatus;
  readonly billingType: BillingType;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

/** What the user submits; text is raw (untrimmed) and optional fields may be empty. */
export interface ClientInput {
  readonly name: string;
  readonly contactName?: string | null;
  readonly phone?: string | null;
  readonly email?: string | null;
  readonly notes?: string | null;
  readonly status?: ClientStatus;
  readonly billingType?: BillingType;
}

export type ClientFields = Pick<Client, 'name' | 'contactName' | 'phone' | 'email' | 'notes' | 'status' | 'billingType'>;

export const CLIENT_LIMITS = { name: 200, contactName: 200, phone: 50, email: 200, notes: 5000 } as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[0-9+\-\s]+$/;

/** Normalizes (trim, empty → null) and validates per docs/02-ui-spec.md §2. */
export const validateClientInput = (input: ClientInput): { fields: ClientFields; errors: FieldErrors } => {
  const errors: FieldErrors = {};
  const fields: ClientFields = {
    name: requireText(errors, 'name', input.name, CLIENT_LIMITS.name),
    contactName: optionalText(errors, 'contactName', input.contactName, CLIENT_LIMITS.contactName),
    phone: optionalText(errors, 'phone', input.phone, CLIENT_LIMITS.phone),
    email: optionalText(errors, 'email', input.email, CLIENT_LIMITS.email),
    notes: optionalText(errors, 'notes', input.notes, CLIENT_LIMITS.notes),
    status: oneOf(errors, 'status', input.status, CLIENT_STATUSES, 'active'),
    billingType: oneOf(errors, 'billingType', input.billingType, BILLING_TYPES, 'per_model'),
  };
  if (fields.email !== null && errors['email'] === undefined && !EMAIL.test(fields.email)) errors['email'] = 'invalid_email';
  if (fields.phone !== null && errors['phone'] === undefined && !PHONE.test(fields.phone)) errors['phone'] = 'invalid_phone';
  return { fields, errors };
};
