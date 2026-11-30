import { useState, type FormEvent } from 'react';
import type { BillingType, Client, ClientStatus } from '../../../domain/clients/Client';
import { Dialog } from '../../components/Dialog';
import { SelectField, TextAreaField, TextField } from '../../components/FormFields';
import { ActionError } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { billingTypeOptions, clientStatusOptions } from '../labels';

const t = he.clients;

/** New / edit client (docs/02-ui-spec.md §2–3). The use case is the authority for validation. */
export const ClientFormDialog = ({
  client,
  onClose,
  onSaved,
}: {
  client: Client | null;
  onClose: () => void;
  onSaved: (client: Client) => void;
}) => {
  const useCases = useUseCases();
  const { submitting, error, submit } = useSubmit();
  const [name, setName] = useState(client?.name ?? '');
  const [contactName, setContactName] = useState(client?.contactName ?? '');
  const [phone, setPhone] = useState(client?.phone ?? '');
  const [email, setEmail] = useState(client?.email ?? '');
  const [status, setStatus] = useState<ClientStatus>(client?.status ?? 'active');
  const [billingType, setBillingType] = useState<BillingType>(client?.billingType ?? 'per_model');
  const [notes, setNotes] = useState(client?.notes ?? '');

  const errors = fieldErrorMessages(error, { name: he.duplicateMessages.client });

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const input = { name, contactName, phone, email, status, billingType, notes };
    const result = await submit(() => (client ? useCases.clients.update(client.id, input) : useCases.clients.create(input)));
    if (result?.ok) onSaved(result.value);
  };

  return (
    <Dialog title={client ? t.editClient : t.newClient} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        <TextField label={t.fields.name} value={name} onChange={setName} required error={errors['name']} />
        <TextField label={t.fields.contactName} value={contactName} onChange={setContactName} error={errors['contactName']} />
        <TextField label={t.fields.phone} type="tel" ltr value={phone} onChange={setPhone} error={errors['phone']} />
        <TextField label={t.fields.email} type="email" ltr value={email} onChange={setEmail} error={errors['email']} />
        <SelectField
          label={t.fields.status}
          value={status}
          onChange={(value) => setStatus(value as ClientStatus)}
          options={clientStatusOptions}
          error={errors['status']}
        />
        <SelectField
          label={t.fields.billingType}
          value={billingType}
          onChange={(value) => setBillingType(value as BillingType)}
          options={billingTypeOptions}
          error={errors['billingType']}
        />
        <TextAreaField label={t.fields.notes} value={notes} onChange={setNotes} error={errors['notes']} />
        {error?.code !== 'VALIDATION_FAILED' && <ActionError error={error} />}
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
