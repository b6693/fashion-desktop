import type { RuntimeCapabilities } from '../ports/RuntimeCapabilities';
import type { UseCases } from './UseCases';

/** Everything the UI receives from the composition root (src/main.tsx). */
export interface AppServices {
  readonly useCases: UseCases;
  readonly capabilities: RuntimeCapabilities;
}
