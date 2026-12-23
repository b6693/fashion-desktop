import { useEffect, useRef, useState } from 'react';
import { formatMeasurement } from '../../../domain/grading/precision';
import type { ModelParameter } from '../../../domain/parameters/ModelParameter';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { decimalText, parseDecimal } from '../../lib/numbers';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';

const t = he.workingTable;

/**
 * The base value of one parameter, edited in the working table (2026-12-23): a click or Enter opens the input,
 * Enter saves and keeps the focus, Escape cancels, leaving saves a valid change. The table is not recalculated
 * here – the two calculation actions stay the only ones (D-26).
 */
export const BaseValueCell = ({ modelId, parameter, onSaved }: { modelId: string; parameter: ModelParameter; onSaved: () => void }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const { error, submit, clearError } = useSubmit();
  const [text, setText] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  // Enter saves and then the input disappears, which blurs it – that blur must not save a second time; nor may a
  // blur after Escape save what was typed.
  const saving = useRef(false);
  const open = useRef(false);
  const label = fill(t.baseValueLabel, { letter: parameter.letter, name: parameter.name });
  const shown = parameter.baseValue === null ? he.baseValues.missingMark : formatMeasurement(parameter.baseValue);
  const message = localError ?? fieldErrorMessages(error)[`baseValues.${parameter.id}`] ?? null;

  useEffect(() => {
    if (text !== null || !refocus.current) return;
    refocus.current = false;
    button.current?.focus();
  });

  const close = (keepFocus: boolean) => {
    open.current = false;
    refocus.current = keepFocus;
    setText(null);
    setLocalError(null);
    clearError();
  };

  const save = async (keepFocus: boolean) => {
    if (text === null || !open.current || saving.current) return;
    const value = parseDecimal(text);
    if (value === 'invalid') {
      if (keepFocus) setLocalError(he.fieldErrors.invalid_number);
      else close(false);
      return;
    }
    if (value === parameter.baseValue) {
      close(keepFocus);
      return;
    }
    saving.current = true;
    try {
      const result = await submit(() => useCases.parameters.saveBaseValues(modelId, [{ parameterId: parameter.id, baseValue: value }]));
      if (result?.ok) {
        toast(t.baseValueSaved);
        close(keepFocus);
        onSaved();
      }
    } finally {
      saving.current = false;
    }
  };

  if (text === null) {
    return (
      <button
        ref={button}
        type="button"
        className={parameter.baseValue === null ? 'value-button value-button--missing' : 'value-button'}
        aria-label={`${label}: ${shown}`}
        onClick={() => {
          open.current = true;
          setText(decimalText(parameter.baseValue));
        }}
      >
        {parameter.baseValue === null ? <span className="badge badge--warning">{shown}</span> : <bdi dir="ltr">{shown}</bdi>}
      </button>
    );
  }
  return (
    <>
      <input
        className="number-input number-input--cell"
        dir="ltr"
        inputMode="decimal"
        aria-label={label}
        aria-invalid={message ? true : undefined}
        autoFocus
        value={text}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void save(true);
          }
          if (e.key === 'Escape') close(true);
        }}
        onBlur={() => void save(false)}
      />
      {message && <span className="field-error">{message}</span>}
    </>
  );
};
