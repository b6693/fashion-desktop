import type { Uuid } from '../../shared/ids';

export interface IdGenerator {
  newId(): Uuid;
}
