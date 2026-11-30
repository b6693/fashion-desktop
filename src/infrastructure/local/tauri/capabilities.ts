import { NO_CAPABILITIES, type RuntimeCapabilities } from '../../../ports/RuntimeCapabilities';

// Each capability becomes true in the stage that implements its service
// (export – stage 5, D-11; Excel import – stage 6ב, BR-23; files and Illustrator – stage 7, D-09, D-38; backup and restore – stage 9, D-08;
// copying a table to the clipboard – D-43).
export const localCapabilities: RuntimeCapabilities = {
  ...NO_CAPABILITIES,
  canExportFile: true,
  canImportFile: true,
  canOpenLocalFile: true,
  canOpenLocalFolder: true,
  canPickLocalFile: true,
  canPickLocalFolder: true,
  canCopyIntoWorkspace: true,
  canBackupLocally: true,
  canRestoreLocally: true,
  canCopyToClipboard: true,
};
