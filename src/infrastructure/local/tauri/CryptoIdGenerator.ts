import type { Uuid } from '../../../shared/ids';
import type { IdGenerator } from '../../../ports/services/IdGenerator';

/** UUID v4 from the WebView's Web Crypto API. */
export class CryptoIdGenerator implements IdGenerator {
  newId(): Uuid {
    return crypto.randomUUID() as Uuid;
  }
}
