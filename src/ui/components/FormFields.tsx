import { useId, type ReactNode } from 'react';

// Labelled form controls with the error shown next to the field (.claude/rules/frontend.md).

interface FieldProps {
  readonly label: string;
  readonly error?: string | undefined;
  readonly required?: boolean;
  readonly hint?: string;
}

const FieldShell = ({
  id,
  label,
  error,
  required,
  hint,
  children,
}: FieldProps & { id: string; children: ReactNode }) => (
  <div className="field">
    <label htmlFor={id}>
      {label}
      {required && <span aria-hidden="true"> *</span>}
    </label>
    {children}
    {hint && <p className="field-hint">{hint}</p>}
    {error && (
      <p id={`${id}-error`} className="field-error">
        {error}
      </p>
    )}
  </div>
);

const describedBy = (id: string, error: string | undefined) => (error ? `${id}-error` : undefined);

export const TextField = ({
  value,
  onChange,
  type = 'text',
  ltr = false,
  placeholder,
  ...field
}: FieldProps & {
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'email' | 'tel' | 'date' | 'month' | 'datetime-local' | 'number';
  /** For codes, numbers, emails and phone numbers inside Hebrew UI. */
  ltr?: boolean;
  placeholder?: string;
}) => {
  const id = useId();
  return (
    <FieldShell id={id} {...field}>
      <input
        id={id}
        type={type}
        value={value}
        dir={ltr ? 'ltr' : undefined}
        placeholder={placeholder}
        required={field.required}
        aria-invalid={field.error ? true : undefined}
        aria-describedby={describedBy(id, field.error)}
        onChange={(event) => onChange(event.target.value)}
      />
    </FieldShell>
  );
};

export const TextAreaField = ({ value, onChange, ...field }: FieldProps & { value: string; onChange: (value: string) => void }) => {
  const id = useId();
  return (
    <FieldShell id={id} {...field}>
      <textarea
        id={id}
        rows={3}
        value={value}
        aria-invalid={field.error ? true : undefined}
        aria-describedby={describedBy(id, field.error)}
        onChange={(event) => onChange(event.target.value)}
      />
    </FieldShell>
  );
};

export interface SelectOption {
  readonly value: string;
  readonly label: string;
}

export const SelectField = ({
  value,
  onChange,
  options,
  placeholder,
  disabled = false,
  ...field
}: FieldProps & {
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  /** Empty first option. */
  placeholder?: string;
  disabled?: boolean;
}) => {
  const id = useId();
  return (
    <FieldShell id={id} {...field}>
      <select
        id={id}
        value={value}
        required={field.required}
        disabled={disabled}
        aria-invalid={field.error ? true : undefined}
        aria-describedby={describedBy(id, field.error)}
        onChange={(event) => onChange(event.target.value)}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
};
