import type { ModelFileItem } from '../../../application/UseCases';
import { isCoverImage } from '../../../domain/files/FileReference';
import { he } from '../../i18n/he';
import { fill } from '../labels';

const t = he.files;

/** A list of model files with their actions (docs/02-ui-spec.md §8.2). "Missing" is text, not colour only. */
export const FilesTable = ({
  files,
  canOpen,
  canChange,
  busy,
  onOpen,
  onRelink,
  onUnlink,
  onSetCover,
}: {
  files: readonly ModelFileItem[];
  canOpen: boolean;
  canChange: boolean;
  busy: boolean;
  onOpen: (file: ModelFileItem) => void;
  onRelink: (file: ModelFileItem) => void;
  onUnlink: (file: ModelFileItem) => void;
  onSetCover: (file: ModelFileItem) => void;
}) => (
  <table className="table">
    <thead>
      <tr>
        <th scope="col">{t.columns.name}</th>
        <th scope="col">{t.columns.type}</th>
        <th scope="col">{t.columns.size}</th>
        <th scope="col">{t.columns.location}</th>
        <th scope="col">{t.columns.actions}</th>
      </tr>
    </thead>
    <tbody>
      {files.map((f) => {
        const name = f.reference.displayName;
        return (
          <tr key={f.id}>
            <td>
              <bdi>{name}</bdi> {f.role === 'cover' && <span className="badge">{t.cover}</span>}
              {f.role === 'illustrator_main' && <span className="badge">{t.main}</span>}
              {f.missing && (
                <span className="badge badge--missing" title={t.missingHint}>
                  {t.missing}
                </span>
              )}
            </td>
            <td>{t.types[f.reference.fileType]}</td>
            <td>
              {f.reference.sizeBytes === null ? he.app.none : <bdi dir="ltr">{fill(t.sizeKb, { size: Math.max(1, Math.round(f.reference.sizeBytes / 1024)) })}</bdi>}
            </td>
            <td>
              <bdi className="muted">
                {f.reference.storageKey}
              </bdi>
            </td>
            <td className="actions">
              {canOpen && !f.missing && (
                <button type="button" className="button button--secondary button--small" onClick={() => onOpen(f)} disabled={busy} aria-label={`${f.reference.fileType === 'illustrator' ? t.openIllustrator : t.open}: ${name}`}>
                  {f.reference.fileType === 'illustrator' ? t.openIllustrator : t.open}
                </button>
              )}
              {canChange && isCoverImage(name) && f.role !== 'cover' && !f.missing && (
                <button type="button" className="button button--ghost button--small" onClick={() => onSetCover(f)} disabled={busy} aria-label={`${t.setCover}: ${name}`}>
                  {t.setCover}
                </button>
              )}
              {canChange && f.missing && (
                <button type="button" className="button button--secondary button--small" onClick={() => onRelink(f)} disabled={busy} aria-label={`${t.relink}: ${name}`}>
                  {t.relink}
                </button>
              )}
              {canChange && (
                <button type="button" className="button button--ghost button--small" onClick={() => onUnlink(f)} disabled={busy} aria-label={`${t.unlink}: ${name}`}>
                  {t.unlink}
                </button>
              )}
            </td>
          </tr>
        );
      })}
    </tbody>
  </table>
);
