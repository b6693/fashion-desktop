import type { Season } from '../../domain/seasons/Season';

export interface SeasonSummary extends Season {
  readonly clientName: string;
  readonly modelCount: number;
}

export interface SeasonRepository {
  /** Ordered by year (newest first), then name. */
  listByClient(clientId: string): Promise<SeasonSummary[]>;
  get(id: string): Promise<SeasonSummary | null>;
  findByName(clientId: string, name: string): Promise<Season | null>;
  insert(season: Season): Promise<void>;
  update(season: Season): Promise<void>;
  delete(id: string): Promise<void>;
}
