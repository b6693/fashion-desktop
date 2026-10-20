import { NO_CAPABILITIES, type RuntimeCapabilities } from '../../../ports/RuntimeCapabilities';

// Each capability becomes true in the stage that implements its service
// (files and Illustrator – stage 7, backup and restore – stage 9, export – D-11).
export const localCapabilities: RuntimeCapabilities = { ...NO_CAPABILITIES };
