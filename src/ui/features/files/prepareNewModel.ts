import type { UseCases } from '../../../application/UseCases';
import { he } from '../../i18n/he';
import { fill } from '../labels';

/**
 * After a model is created: for a duplicate the Illustrator files are copied next to the source files
 * (D-09, D-18). Never blocks – returns the extra messages to show (docs/02-ui-spec.md §7 messages).
 */
export const prepareNewModel = async (useCases: UseCases, modelId: string): Promise<string[]> => {
  const result = await useCases.files.prepareNewModel(modelId).catch(() => null);
  if (result === null || !result.ok) return [he.files.prepareFailed];
  const outcome = result.value;
  const messages: string[] = [];
  if (outcome.copiedFiles > 0) messages.push(fill(he.files.copiedFiles, { count: outcome.copiedFiles }));
  if (outcome.failedFiles > 0) messages.push(fill(he.files.copyFailed, { count: outcome.failedFiles }));
  return messages;
};
