import type { Model } from '../../domain/models/Model';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';

/** Drops the display fields of a summary, leaving the stored entity. */
export const toModel = (summary: ModelSummary): Model => {
  const {
    clientName: _c,
    seasonName: _s,
    modelTypeName: _t,
    categoryName: _g,
    initialSizeSetName: _n,
    baseSizeLabel: _b,
    firstSizeLabel: _f,
    lastSizeLabel: _l,
    activeSizeCount: _a,
    sourceMasterName: _m,
    sourceMasterVersion: _v,
    sourceModelName: _o,
    ...model
  } = summary;
  return model;
};
