import type { BlockingIssue } from '../../../domain/grading/integrity';
import { formatIncrement } from '../../../domain/grading/precision';
import type { GradingIssue, GradingMethod, GradingWarning, SizeSpan } from '../../../domain/grading/rules';
import { he } from '../../i18n/he';
import { fill } from '../labels';

// Hebrew text for grading issues and warnings (BR-08d, D-15, D-19).

const t = he.integrity;

const transition = (s: SizeSpan) => `${s.from}→${s.to}`;
const range = (s: SizeSpan) => `${s.from}–${s.to}`;

export const blockingMessage = (issue: BlockingIssue): string => t.blocking[issue.code];

export const issueMessage = (issue: GradingIssue): string =>
  issue.code === 'missing_manual_transition' ? fill(t.issues.missing_manual_transition, { ...issue.transition }) : t.issues[issue.code];

export const warningMessage = (warning: GradingWarning): string => {
  switch (warning.code) {
    case 'range_gap':
      return fill(t.warnings.range_gap, { transitions: warning.transitions.map(transition).join(', '), range: range(warning.range) });
    case 'range_overlap':
      return fill(t.warnings.range_overlap, {
        first: range(warning.ranges[0]),
        second: range(warning.ranges[1]),
        where: warning.transitions.length > 0 ? fill(t.warnings.range_overlap_where, { transitions: warning.transitions.map(transition).join(', ') }) : '',
        winner: range(warning.winner),
      });
    case 'manual_unused_rule':
      return fill(t.warnings.manual_unused_rule, { ...warning.transition });
    case 'duplicate_letter':
      return fill(t.warnings.duplicate_letter, { letter: warning.letter });
  }
};

export const methodLabel = (method: GradingMethod | null): string => (method ? he.grading.methods[method] : he.grading.noMethod);

/** Rule summary for the overview (docs/02-ui-spec.md §8.6), e.g. "+3" or "3–8: +3, 8–12: +2". */
export const ruleSummary = (
  method: GradingMethod | null,
  fixedIncrement: number | null,
  rows: readonly { fromSizeId: string; toSizeId: string; increment: number }[],
  labelOf: (sizeId: string) => string,
  separator: '–' | '→',
): string => {
  if (method === 'fixed') return fixedIncrement === null ? '' : formatIncrement(fixedIncrement);
  return rows.map((r) => `${labelOf(r.fromSizeId)}${separator}${labelOf(r.toSizeId)}: ${formatIncrement(r.increment)}`).join(', ');
};
