import type { CalculationSummary } from '../../../application/UseCases';
import { he } from '../../i18n/he';
import { fill } from '../labels';
import { blockingMessage, issueMessage, warningMessage } from '../parameters/gradingMessages';

const t = he.workingTable;

/** What happened in the last calculation (docs/02-ui-spec.md §8.7 messages). Errors stay until the next run. */
export const CalculationReport = ({ summary }: { summary: CalculationSummary }) => {
  if (summary.blocking.length > 0) {
    return (
      <div className="banner banner--fail" role="alert">
        <strong>{t.blockedTitle}</strong>
        <ul>
          {summary.blocking.map((b) => (
            <li key={b.code}>{blockingMessage(b)}</li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <>
      {summary.failed.length > 0 && (
        <div className="banner banner--fail" role="alert">
          <strong>{t.failedTitle}</strong>
          <ul>
            {summary.failed.map((f) => (
              <li key={f.id}>
                {fill(he.integrity.parameterLine, { letter: f.letter, name: f.name })}: {f.items.map(issueMessage).join('; ')}
              </li>
            ))}
          </ul>
        </div>
      )}
      {summary.warnings.length > 0 && (
        <div className="notice" role="status">
          <strong>{t.warningsTitle}</strong>
          <ul className="warning-list">
            {summary.warnings.flatMap((w) =>
              w.items.map((item, i) => (
                <li key={`${w.id}-${i}`}>
                  {fill(he.integrity.parameterLine, { letter: w.letter, name: w.name })}: {warningMessage(item)}
                </li>
              )),
            )}
          </ul>
        </div>
      )}
    </>
  );
};
