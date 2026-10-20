import { CLIENT_STATUSES, type ClientStatus } from '../../domain/clients/Client';
import { MODEL_STATUSES, type ModelStatus } from '../../domain/models/Model';
import { SEASON_STATUSES, type SeasonStatus } from '../../domain/seasons/Season';
import type { SelectOption } from '../components/FormFields';
import { he } from '../i18n/he';

export const clientStatusLabel = (status: ClientStatus): string => he.clientStatus[status];
export const seasonStatusLabel = (status: SeasonStatus): string => he.seasonStatus[status];
export const modelStatusLabel = (status: ModelStatus): string => he.modelStatus[status];

export const clientStatusOptions: readonly SelectOption[] = CLIENT_STATUSES.map((s) => ({ value: s, label: clientStatusLabel(s) }));
export const seasonStatusOptions: readonly SelectOption[] = SEASON_STATUSES.map((s) => ({ value: s, label: seasonStatusLabel(s) }));
export const modelStatusOptions: readonly SelectOption[] = MODEL_STATUSES.map((s) => ({ value: s, label: modelStatusLabel(s) }));
