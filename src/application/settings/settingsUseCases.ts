import { AppErrorException, appError } from '../../shared/AppError';
import type { AppSettingsService, DeviceSettings } from '../../ports/services/AppSettingsService';
import type { DialogService } from '../../ports/services/DialogService';
import type { Logger } from '../../ports/services/Logger';
import type { SettingsUseCases } from '../UseCases';
import { createRunner } from '../common/useCaseRunner';

// Device settings of this computer (docs/00-architecture.md §10, docs/02-ui-spec.md §11): the workspace
// folder (D-09). Changing it moves no files – keys stay relative and resolve from the new folder.

export interface SettingsDeps {
  readonly logger: Logger;
  readonly appSettings?: AppSettingsService;
  readonly dialogService?: DialogService;
}

const EMPTY: DeviceSettings = { workspaceRoot: null, backupDir: null };

export const makeSettingsUseCases = ({ logger, appSettings, dialogService }: SettingsDeps): SettingsUseCases => {
  const run = createRunner(logger);
  return {
    getDevice: () => run('settings.getDevice', async () => (appSettings ? appSettings.getDeviceSettings() : EMPTY)),

    chooseWorkspace: () =>
      run('settings.chooseWorkspace', async () => {
        if (!appSettings || !dialogService) throw new AppErrorException(appError('CAPABILITY_UNAVAILABLE', 'device settings are not available'));
        const folder = await dialogService.pickFolder('workspace');
        if (folder === null) return null;
        const settings = await appSettings.updateDeviceSettings({ workspaceRoot: folder });
        logger.info('workspace folder chosen');
        return settings;
      }),
  };
};
