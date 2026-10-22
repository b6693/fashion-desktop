import { useState } from 'react';
import type { IntegrityReport } from '../../../domain/grading/integrity';
import { ActionError } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';
import { blockingMessage, issueMessage, warningMessage } from './gradingMessages';

const t = he.integrity;

/** "בדיקת שלמות" – what is missing before calculation (BR-08d; docs/02-ui-spec.md §8.5). */
export const IntegrityPanel = ({ modelId }: { modelId: string }) => {
  const useCases = useUseCases();
  const { submitting, error, submit } = useSubmit();
  const [report, setReport] = useState<IntegrityReport | null>(null);

  const check = async () => {
    const result = await submit(() => useCases.parameters.checkIntegrity(modelId));
    if (result?.ok) setReport(result.value);
  };

  return (
    <section className="integrity" aria-label={t.title}>
      <button type="button" className="button button--secondary" onClick={check} disabled={submitting}>
        {t.run}
      </button>
      <ActionError error={error} />
      {report && (
        <div className={report.ready ? 'banner banner--ok' : 'banner banner--fail'} role="status">
          <strong>{report.ready ? t.ready : t.notReady}</strong>
          {report.blocking.length > 0 && (
            <ul>
              {report.blocking.map((issue) => (
                <li key={issue.code}>{blockingMessage(issue)}</li>
              ))}
            </ul>
          )}
          {report.parameters.some((p) => p.issues.length > 0 || p.warnings.length > 0) && (
            <ul className="integrity-list">
              {report.parameters
                .filter((p) => p.issues.length > 0 || p.warnings.length > 0)
                .map((p) => (
                  <li key={p.parameterId}>
                    <strong>{fill(t.parameterLine, { letter: p.letter, name: p.name })}</strong>
                    <ul>
                      {p.issues.map((issue, i) => (
                        <li key={`i${i}`} className="integrity-issue">
                          {issueMessage(issue)}
                        </li>
                      ))}
                      {p.warnings.map((warning, i) => (
                        <li key={`w${i}`} className="integrity-warning">
                          {warningMessage(warning)}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
