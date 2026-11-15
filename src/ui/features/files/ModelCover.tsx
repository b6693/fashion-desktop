import { useCallback } from 'react';
import { he } from '../../i18n/he';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';

/**
 * The cover image of a model (docs/02-ui-spec.md §6, §8): the image when there is one, otherwise the
 * first letter of the name. A missing or unreadable image also shows the placeholder.
 */
export const ModelCover = ({ modelId, name, className = 'gallery-cover' }: { modelId: string; name: string; className?: string }) => {
  const useCases = useUseCases();
  const load = useCallback(() => useCases.files.coverImage(modelId), [useCases, modelId]);
  const { state } = useAsyncResult(load);
  const image = state.status === 'success' ? state.value : null;
  if (image) return <img className={className} src={image} alt={fill(he.files.coverOf, { name })} />;
  return (
    <div className={className} role="img" aria-label={he.gallery.noCover}>
      <span aria-hidden="true">{name.slice(0, 1)}</span>
    </div>
  );
};
