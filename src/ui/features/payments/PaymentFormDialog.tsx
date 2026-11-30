import { useCallback, useState, type FormEvent } from 'react';
import type { PaymentItem } from '../../../application/UseCases';
import { fromMinor, type BillingStage } from '../../../domain/payments/Payment';
import { ok } from '../../../shared/Result';
import { Dialog } from '../../components/Dialog';
import { SelectField, TextAreaField, TextField } from '../../components/FormFields';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { loadAll } from '../../lib/loadAll';
import { parseDecimal } from '../../lib/numbers';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { billingStageOptions, currencyOptions, paymentStatusOptions } from '../labels';

const t = he.payments;
const f = t.fields;

/** Messages that read better on this form than the general ones. */
const screenMessages = (details: Readonly<Record<string, unknown>> | undefined): Record<string, string> => ({
  ...(details?.['dueDate'] === 'end_before_start' ? { dueDate: t.dueBeforeCharge } : {}),
  ...(details?.['modelId'] === 'invalid_value' ? { modelId: t.modelNotInClient } : {}),
  ...(details?.['amount'] === 'invalid_value' ? { amount: t.amountInvalid } : {}),
  ...(details?.['accountingDocUrl'] === 'invalid_value' ? { accountingDocUrl: t.urlInvalid } : {}),
});

/**
 * What the screen fills in: the model tab fixes client, season and model (docs/02-ui-spec.md §8.11); the client card
 * fixes the client and, for a monthly client, suggests stage and month (§3, D-42).
 */
export interface PaymentContext {
  readonly clientId?: string;
  readonly seasonId?: string;
  readonly modelId?: string;
  readonly fixed?: boolean;
  readonly clientFixed?: boolean;
  readonly billingStage?: BillingStage;
  readonly billingMonth?: string;
}

/** New / edit charge (docs/02-ui-spec.md §10; BR-21, D-12, D-22). */
export const PaymentFormDialog = ({
  payment,
  context = {},
  onClose,
  onSaved,
}: {
  payment: PaymentItem | null;
  context?: PaymentContext;
  onClose: () => void;
  onSaved: (message: string) => void;
}) => {
  const useCases = useUseCases();
  const { submitting, error, submit } = useSubmit();
  const [clientId, setClientId] = useState(payment?.clientId ?? context.clientId ?? '');
  const [seasonId, setSeasonId] = useState<string>(payment?.seasonId ?? context.seasonId ?? '');
  const [modelId, setModelId] = useState<string>(payment?.modelId ?? context.modelId ?? '');
  const [billingStage, setBillingStage] = useState<string>(payment?.billingStage ?? context.billingStage ?? '');
  const [billingMonth, setBillingMonth] = useState<string>(payment ? (payment.billingMonth ?? '') : (context.billingMonth ?? ''));
  const [amount, setAmount] = useState(payment ? String(fromMinor(payment.amountMinor)) : '');
  const [currency, setCurrency] = useState<string>(payment?.currency ?? 'ILS');
  const [chargeDate, setChargeDate] = useState<string>(payment?.chargeDate ?? '');
  const [dueDate, setDueDate] = useState<string>(payment?.dueDate ?? '');
  const [paidDate, setPaidDate] = useState<string>(payment?.paidDate ?? '');
  const [status, setStatus] = useState<string>(payment?.status ?? 'open');
  const [docNumber, setDocNumber] = useState(payment?.accountingDocNumber ?? '');
  const [docUrl, setDocUrl] = useState(payment?.accountingDocUrl ?? '');
  const [notes, setNotes] = useState(payment?.notes ?? '');
  const [amountError, setAmountError] = useState<string | undefined>();
  const fixed = context.fixed === true;

  const load = useCallback(
    () =>
      loadAll({
        clients: useCases.clients.list(),
        seasons: clientId ? useCases.seasons.listByClient(clientId) : Promise.resolve(ok([])),
        models: clientId ? useCases.models.list({ clientId, ...(seasonId ? { seasonId } : {}), includeArchived: true }) : Promise.resolve(ok([])),
      }),
    [useCases, clientId, seasonId],
  );
  const options = useAsyncResult(load).state;
  const opts = options.status === 'success' ? options.value : { clients: [], seasons: [], models: [] };
  const errors = { ...fieldErrorMessages(error), ...screenMessages(error?.details) };
  const fieldError = Object.keys(errors).length > 0;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseDecimal(amount);
    if (parsed === 'invalid') {
      setAmountError(he.fieldErrors.invalid_number);
      return;
    }
    setAmountError(undefined);
    const input = {
      clientId,
      seasonId: seasonId || null,
      modelId: modelId || null,
      billingStage,
      billingMonth: billingMonth || null,
      amount: parsed,
      currency,
      chargeDate: chargeDate || null,
      dueDate: dueDate || null,
      paidDate: paidDate || null,
      status,
      accountingDocNumber: docNumber,
      accountingDocUrl: docUrl,
      notes,
    };
    const result = await submit(() => (payment ? useCases.payments.update(payment.id, input) : useCases.payments.create(input)));
    if (result?.ok) onSaved(payment ? t.updated : t.created);
  };

  return (
    <Dialog title={payment ? t.editPayment : t.newPayment} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="payment-form">
        <SelectField
          label={f.clientId}
          required
          value={clientId}
          onChange={(value) => {
            setClientId(value);
            setSeasonId('');
            setModelId('');
          }}
          options={opts.clients.map((c) => ({ value: c.id, label: c.name }))}
          placeholder={t.chooseClient}
          error={errors['clientId']}
          disabled={fixed || context.clientFixed === true}
        />
        <SelectField
          label={f.seasonId}
          value={seasonId}
          onChange={(value) => {
            setSeasonId(value);
            setModelId('');
          }}
          options={opts.seasons.map((s) => ({ value: s.id, label: s.name }))}
          placeholder={t.noSeason}
          error={errors['seasonId']}
          disabled={fixed}
        />
        <SelectField
          label={f.modelId}
          value={modelId}
          onChange={(value) => {
            setModelId(value);
            const model = opts.models.find((m) => m.id === value);
            if (model && !seasonId) setSeasonId(model.seasonId);
          }}
          options={opts.models.map((m) => ({ value: m.id, label: m.modelNumber ? `${m.name} (${m.modelNumber})` : m.name }))}
          placeholder={t.noModel}
          error={errors['modelId']}
          disabled={fixed}
        />
        <div className="form-row">
          <SelectField label={f.billingStage} required value={billingStage} onChange={setBillingStage} options={billingStageOptions} placeholder={t.chooseStage} error={errors['billingStage']} />
          <TextField label={f.billingMonth} type="month" ltr value={billingMonth} onChange={setBillingMonth} hint={t.monthHint} error={errors['billingMonth']} />
        </div>
        <div className="form-row">
          <TextField label={f.amount} required ltr value={amount} onChange={setAmount} hint={t.amountHint} error={amountError ?? errors['amount']} />
          <SelectField label={f.currency} required value={currency} onChange={setCurrency} options={currencyOptions} error={errors['currency']} />
        </div>
        <div className="form-row">
          <TextField label={f.chargeDate} type="date" value={chargeDate} onChange={setChargeDate} error={errors['chargeDate']} />
          <TextField label={f.dueDate} type="date" value={dueDate} onChange={setDueDate} error={errors['dueDate']} />
        </div>
        <div className="form-row">
          <SelectField label={f.status} required value={status} onChange={setStatus} options={paymentStatusOptions} error={errors['status']} />
          <TextField label={f.paidDate} type="date" value={paidDate} onChange={setPaidDate} error={errors['paidDate']} />
        </div>
        <TextField label={f.accountingDocNumber} ltr value={docNumber} onChange={setDocNumber} error={errors['accountingDocNumber']} />
        <TextField label={f.accountingDocUrl} ltr value={docUrl} onChange={setDocUrl} hint={t.urlHint} error={errors['accountingDocUrl']} />
        <TextAreaField label={f.notes} value={notes} onChange={setNotes} error={errors['notes']} />
        {error && !fieldError && (
          <p className="form-error" role="alert">
            {errorMessage(error)}
          </p>
        )}
        <div className="dialog-actions">
          <button type="submit" className="button" disabled={submitting}>
            {submitting ? he.app.saving : he.app.save}
          </button>
          <button type="button" className="button button--secondary" onClick={onClose}>
            {he.app.cancel}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
