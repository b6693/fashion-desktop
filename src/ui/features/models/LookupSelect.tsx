import { useCallback, useState } from 'react';
import { SelectField } from '../../components/FormFields';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';

/**
 * Select from a managed value list with "+ add new" inside the form (D-25).
 * Inactive values are not offered, except the one already assigned.
 */
export const LookupSelect = ({
  kind,
  label,
  addLabel,
  value,
  onChange,
  required = false,
  placeholder,
  error,
}: {
  kind: 'modelTypes' | 'modelCategories';
  label: string;
  addLabel: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder: string;
  error?: string | undefined;
}) => {
  const useCases = useUseCases();
  const load = useCallback(() => useCases[kind].list({ includeInactive: true }), [useCases, kind]);
  const { state, reload } = useAsyncResult(load);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const add = useSubmit();

  const items = state.status === 'success' ? state.value.filter((item) => item.isActive || item.id === value) : [];
  const options = items.map((item) => ({ value: item.id, label: item.isActive ? item.name : `${item.name} (${he.lookups.inactive})` }));
  const addError = fieldErrorMessages(add.error, { name: he.duplicateMessages.lookup })['name'];

  const onAdd = async () => {
    const result = await add.submit(() => useCases[kind].create(newName));
    if (result?.ok) {
      await reload();
      onChange(result.value.id);
      setAdding(false);
      setNewName('');
    }
  };

  return (
    <div className="lookup-select">
      <SelectField
        label={label}
        value={value}
        onChange={onChange}
        options={options}
        placeholder={placeholder}
        required={required}
        error={error}
      />
      {adding ? (
        <div className="inline-add">
          <input
            aria-label={`${label} – ${he.lookups.newValue}`}
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
          />
          <button type="button" className="button button--small" onClick={onAdd} disabled={add.submitting}>
            {he.lookups.add}
          </button>
          <button type="button" className="button button--ghost button--small" onClick={() => setAdding(false)}>
            {he.app.cancel}
          </button>
          {addError && <p className="field-error">{addError}</p>}
        </div>
      ) : (
        <button type="button" className="link-button" onClick={() => setAdding(true)}>
          {addLabel}
        </button>
      )}
    </div>
  );
};
