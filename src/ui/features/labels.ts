import { BILLING_TYPES, CLIENT_STATUSES, type BillingType, type ClientStatus } from '../../domain/clients/Client';
import { CORRECTION_TYPES, type CorrectionType } from '../../domain/corrections/Correction';
import { VERSION_STATUSES, type VersionStatus } from '../../domain/versions/Version';
import { MASTER_STATUSES, type MasterStatus } from '../../domain/masterModels/MasterModel';
import { MODEL_STATUSES, type ModelStatus } from '../../domain/models/Model';
import { BILLING_STAGES, CURRENCIES, PAYMENT_STATUSES, type BillingStage, type Currency, type PaymentStatus } from '../../domain/payments/Payment';
import { WORK_TYPES, type WorkType } from '../../domain/timeEntries/TimeEntry';
import { PRODUCT_FILE_STATUSES, type ProductFileStatus } from '../../domain/productFiles/ProductFile';
import { SEASON_STATUSES, type SeasonStatus } from '../../domain/seasons/Season';
import type { ModelSizeSource } from '../../domain/sizes/ModelSize';
import { SIZE_TYPES, type SizeType } from '../../domain/sizes/Size';
import type { SelectOption } from '../components/FormFields';
import { he } from '../i18n/he';

export const clientStatusLabel = (status: ClientStatus): string => he.clientStatus[status];
export const billingTypeLabel = (type: BillingType): string => he.billingType[type];
export const seasonStatusLabel = (status: SeasonStatus): string => he.seasonStatus[status];
export const modelStatusLabel = (status: ModelStatus): string => he.modelStatus[status];
export const sizeTypeLabel = (type: SizeType): string => he.sizeType[type];
export const versionStatusLabel = (status: VersionStatus): string => he.versionStatus[status];
export const billingStageOptions: readonly SelectOption[] = BILLING_STAGES.map((s) => ({ value: s, label: he.billingStage[s] }));
export const paymentStatusOptions: readonly SelectOption[] = PAYMENT_STATUSES.map((s) => ({ value: s, label: he.paymentStatus[s] }));
export const currencyOptions: readonly SelectOption[] = CURRENCIES.map((c) => ({ value: c, label: he.currency[c] }));
export const productFileStatusLabel = (status: ProductFileStatus): string => he.productFileStatus[status];
export const productFileStatusOptions: readonly SelectOption[] = PRODUCT_FILE_STATUSES.map((s) => ({ value: s, label: he.productFileStatus[s] }));
export const workTypeOptions: readonly SelectOption[] = WORK_TYPES.map((w) => ({ value: w, label: he.workType[w] }));
export const workTypeLabel = (workType: WorkType | null): string => (workType ? he.workType[workType] : he.timeEntries.noWorkType);
export const billingStageLabel = (stage: BillingStage): string => he.billingStage[stage];
export const paymentStatusLabel = (status: PaymentStatus): string => he.paymentStatus[status];

const NUMBER = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SYMBOL: Readonly<Record<Currency, string>> = { ILS: '₪', USD: '$' };
/** 125050, 'ILS' → "1,250.50 ₪" – agorot / cents to a display amount, without hidden direction marks (D-22). */
export const formatMoney = (amountMinor: number, currency: Currency): string => `${NUMBER.format(amountMinor / 100)} ${SYMBOL[currency]}`;

export const masterStatusLabel = (status: MasterStatus): string => he.masterStatus[status];
export const correctionTypeLabel = (type: CorrectionType): string => he.correctionType[type];
export const modelSizeSourceLabel = (source: ModelSizeSource | null): string => (source ? he.modelSizeSource[source] : he.app.none);

export const clientStatusOptions: readonly SelectOption[] = CLIENT_STATUSES.map((s) => ({ value: s, label: clientStatusLabel(s) }));
export const billingTypeOptions: readonly SelectOption[] = BILLING_TYPES.map((b) => ({ value: b, label: billingTypeLabel(b) }));
export const seasonStatusOptions: readonly SelectOption[] = SEASON_STATUSES.map((s) => ({ value: s, label: seasonStatusLabel(s) }));
export const modelStatusOptions: readonly SelectOption[] = MODEL_STATUSES.map((s) => ({ value: s, label: modelStatusLabel(s) }));
export const versionStatusOptions: readonly SelectOption[] = VERSION_STATUSES.map((s) => ({ value: s, label: versionStatusLabel(s) }));
export const masterStatusOptions: readonly SelectOption[] = MASTER_STATUSES.map((s) => ({ value: s, label: masterStatusLabel(s) }));
export const correctionTypeOptions: readonly SelectOption[] = CORRECTION_TYPES.map((t) => ({ value: t, label: correctionTypeLabel(t) }));
export const sizeTypeOptions: readonly SelectOption[] = SIZE_TYPES.map((t) => ({ value: t, label: sizeTypeLabel(t) }));

/** Replaces {name} placeholders in a text from he.ts. */
export const fill = (text: string, values: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
