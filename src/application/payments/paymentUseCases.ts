import { hasErrors, type FieldErrors } from '../../domain/common/validation';
import { isOutstanding, isOverdue, totalsByCurrency, validatePaymentInput, type Payment, type PaymentFields } from '../../domain/payments/Payment';
import { AppErrorException, appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { PaymentSummary } from '../../ports/repositories/PaymentRepository';
import type { AppSettingsService } from '../../ports/services/AppSettingsService';
import type { Clock } from '../../ports/services/Clock';
import type { DialogService } from '../../ports/services/DialogService';
import type { ExternalApplicationService } from '../../ports/services/ExternalApplicationService';
import type { FileService } from '../../ports/services/FileService';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { PaymentItem, PaymentList, PaymentUseCases } from '../UseCases';
import { createRunner, notFound, ruleViolation, validationFailed } from '../common/useCaseRunner';
import { dropIfUnused, importChosenFile, pickWorkspaceFolder, referenceFor } from '../files/workspaceFiles';

// Charges (BR-21, D-12, D-22; docs/02-ui-spec.md §10, §8.11). "Overdue" by due date is calculated
// against the local date and never stored.

export interface PaymentDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
  readonly fileService?: FileService;
  readonly dialogService?: DialogService;
  readonly externalApps?: ExternalApplicationService;
  readonly appSettings?: AppSettingsService;
}

const unavailable = (what: string) => new AppErrorException(appError('CAPABILITY_UNAVAILABLE', `${what} is not available`));

const toPayment = (summary: PaymentSummary): Payment => {
  const { clientName: _c, seasonName: _s, modelName: _m, modelNumber: _n, accountingDocFile: _f, ...payment } = summary;
  return payment;
};

/** BR-21: the season and the model belong to the client; the model belongs to the chosen season. */
const checkReferences = async (repos: Repositories, fields: PaymentFields): Promise<FieldErrors> => {
  const errors: FieldErrors = {};
  const client = await repos.clients.get(fields.clientId);
  if (client === null) errors['clientId'] = 'not_found';
  if (fields.seasonId !== null) {
    const season = await repos.seasons.get(fields.seasonId);
    if (season === null) errors['seasonId'] = 'not_found';
    else if (season.clientId !== fields.clientId) errors['seasonId'] = 'season_not_in_client';
  }
  if (fields.modelId !== null) {
    const model = await repos.models.get(fields.modelId);
    if (model === null) errors['modelId'] = 'not_found';
    else if (model.clientId !== fields.clientId || (fields.seasonId !== null && model.seasonId !== fields.seasonId)) errors['modelId'] = 'invalid_value';
  }
  return errors;
};

export const makePaymentUseCases = ({ uow, clock, ids, logger, fileService, dialogService, externalApps, appSettings }: PaymentDeps): PaymentUseCases => {
  const run = createRunner(logger);

  const item = (summary: PaymentSummary): PaymentItem => ({ ...summary, overdue: isOverdue(summary, clock.today()) });

  const requirePayment = async (repos: Repositories, id: string) => {
    const payment = await repos.payments.get(id);
    if (payment === null) throw notFound('payment', id);
    return payment;
  };

  const save = (name: string, id: string | null, input: Parameters<PaymentUseCases['create']>[0]) =>
    run(name, () =>
      uow.run(async (repos) => {
        const existing = id === null ? null : toPayment(await requirePayment(repos, id));
        const { fields, errors } = validatePaymentInput(input);
        if (hasErrors(errors)) throw validationFailed(errors);
        const referenceErrors = await checkReferences(repos, fields);
        if (hasErrors(referenceErrors)) throw validationFailed(referenceErrors);
        const now = clock.now();
        const payment: Payment = {
          id: existing?.id ?? ids.newId(),
          ...fields,
          clientId: fields.clientId as Uuid,
          seasonId: fields.seasonId as Uuid | null,
          modelId: fields.modelId as Uuid | null,
          accountingDocFileId: existing?.accountingDocFileId ?? null,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        if (existing === null) await repos.payments.insert(payment);
        else await repos.payments.update(payment);
        logger.info(existing === null ? 'payment created' : 'payment updated', { paymentId: payment.id, status: payment.status });
        return item(await requirePayment(repos, payment.id));
      }),
    );

  const change = (name: string, id: string, update: (payment: Payment) => Payment) =>
    run(name, () =>
      uow.run(async (repos) => {
        const current = toPayment(await requirePayment(repos, id));
        const next = { ...update(current), updatedAt: clock.now() };
        await repos.payments.update(next);
        logger.info(name, { paymentId: id, status: next.status });
        return item(await requirePayment(repos, id));
      }),
    );

  const requireWorkspace = async () => {
    if (!fileService || !appSettings || !dialogService) throw unavailable('files');
    if ((await appSettings.getDeviceSettings()).workspaceRoot === null) throw ruleViolation('workspace_not_set');
    return { service: fileService, dialogs: dialogService };
  };

  return {
    list: (filter = {}) =>
      run('payments.list', () =>
        uow.run(async (repos): Promise<PaymentList> => {
          const { view = 'all', ...scope } = filter;
          const all = (await repos.payments.list(scope)).map(item);
          const outstanding = all.filter(isOutstanding);
          const overdue = all.filter((p) => p.overdue);
          const paid = all.filter((p) => p.status === 'paid');
          const shown = view === 'outstanding' ? outstanding : view === 'overdue' ? overdue : view === 'paid' ? paid : all;
          return {
            payments: shown,
            totals: { outstanding: totalsByCurrency(outstanding), overdue: totalsByCurrency(overdue), paid: totalsByCurrency(paid) },
          };
        }),
      ),

    get: (id) => run('payments.get', () => uow.run(async (repos) => item(await requirePayment(repos, id)))),

    create: (input) => save('payments.create', null, input),

    update: (id, input) => save('payments.update', id, input),

    /** BR-21: paid today unless a paid date was already set. */
    markPaid: (id) => change('payments.markPaid', id, (p) => ({ ...p, status: 'paid', paidDate: p.paidDate ?? clock.today() })),

    cancel: (id) => change('payments.cancel', id, (p) => ({ ...p, status: 'cancelled' })),

    delete: (id) =>
      run('payments.delete', () =>
        uow.run(async (repos) => {
          const payment = await requirePayment(repos, id);
          await repos.payments.delete(id);
          if (payment.accountingDocFileId !== null) await dropIfUnused(repos, payment.accountingDocFileId);
          logger.info('payment deleted', { paymentId: id });
          return null;
        }),
      ),

    attachDocument: (id) =>
      run('payments.attachDocument', async () => {
        const { service, dialogs } = await requireWorkspace();
        await uow.run((r) => requirePayment(r, id));
        const handle = await dialogs.pickFile({ title: 'document' });
        if (handle === null) return null;
        // D-09: a file from outside is copied into a folder the user chooses.
        const file = await importChosenFile(service, handle, () => pickWorkspaceFolder(service, dialogs));
        if (file === null) return null;
        return uow.run(async (repos) => {
          const current = toPayment(await requirePayment(repos, id));
          const reference = await referenceFor(repos, ids, file, clock.now());
          await repos.payments.update({ ...current, accountingDocFileId: reference.id, updatedAt: clock.now() });
          if (current.accountingDocFileId !== null && current.accountingDocFileId !== reference.id) await dropIfUnused(repos, current.accountingDocFileId);
          logger.info('payment document attached', { paymentId: id, copied: file.copied });
          return item(await requirePayment(repos, id));
        });
      }),

    removeDocument: (id) =>
      run('payments.removeDocument', () =>
        uow.run(async (repos) => {
          const current = toPayment(await requirePayment(repos, id));
          if (current.accountingDocFileId === null) return item(await requirePayment(repos, id));
          await repos.payments.update({ ...current, accountingDocFileId: null, updatedAt: clock.now() });
          await dropIfUnused(repos, current.accountingDocFileId);
          return item(await requirePayment(repos, id));
        }),
      ),

    openDocument: (id) =>
      run('payments.openDocument', async () => {
        if (!externalApps) throw unavailable('open document');
        const payment = await uow.run((r) => requirePayment(r, id));
        if (payment.accountingDocFile !== null) {
          await requireWorkspace();
          if (!(await fileService?.exists(payment.accountingDocFile.storageKey).catch(() => false))) {
            throw new AppErrorException(appError('FILE_NOT_FOUND', 'file not found', { name: payment.accountingDocFile.displayName }));
          }
          await externalApps.openFile(payment.accountingDocFile.storageKey);
          return null;
        }
        if (payment.accountingDocUrl !== null) {
          await externalApps.openUrl(payment.accountingDocUrl);
          return null;
        }
        throw ruleViolation('payment_without_document');
      }),
  };
};
