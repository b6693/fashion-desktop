import { NO_CAPABILITIES, type RuntimeCapabilities } from '../../../ports/RuntimeCapabilities';

// Each capability becomes true in the stage that implements its service
// (export – stage 5, D-11; files and Illustrator – stage 7; backup and restore – stage 9).
export const localCapabilities: RuntimeCapabilities = { ...NO_CAPABILITIES, canExportFile: true };
