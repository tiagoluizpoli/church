import {
  addMilliseconds,
  compareInstants,
  type Instant,
  now,
  toDateColumn,
  today,
} from '@lunalabs/time';
import type { IAuthorityManager } from '../domain/contracts/application/authority-manager';
import type {
  ApplyModuleTurnOffsInput,
  CancelModuleTurnOffOutcome,
  CancelModuleTurnOffRequest,
  ChurchModulesView,
  ClearBeforeChangeInput,
  DbChurchModuleManagerDependencies,
  FindMaxTurnOffWaitInput,
  GetChurchModulesInput,
  IChurchModuleManager,
  IsOwnerInput,
  MayChangeModulesInput,
  ModulesChangeClearanceAnswer,
  ReadChurchModulesInput,
  UpdateChurchModulesOutcome,
  UpdateChurchModulesRequest,
} from '../domain/contracts/application/church-module-manager';
import type { IModuleSwitchBilling } from '../domain/contracts/application/module-switch-billing';
import type { IRunningTimeBlockReader } from '../domain/contracts/application/running-time-block-reader';
import type { ChurchRepository } from '../domain/contracts/infrastructure/church.repository';
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '../domain/contracts/infrastructure/church-module.repository';
import type { CycleRepository } from '../domain/contracts/infrastructure/cycle.repository';
import type { PlatformSettingsRepository } from '../domain/contracts/infrastructure/platform-settings.repository';
import { ModulesChangeRefusedError } from '../domain/errors/modules-change-refused';
import { clearModulesChange } from '../domain/services/modules/modules-change-clearance';
import {
  HOUR_MS,
  MAX_WAIT_HOURS,
  parseWaitHours,
} from '../domain/services/settings/wait-hours';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/**
 * A Church's Modules, turned on and off by its Owner and Admins (spec #1549).
 * Every change takes the Church lock first and decides from the state, the
 * caller's access and the time it reads under it, so two changes run one at a
 * time and nobody's earlier read decides anything.
 */
export class DbChurchModuleManager implements IChurchModuleManager {
  private readonly authorityManager: IAuthorityManager;
  private readonly churchAccessRepository: ChurchAccessRepository;
  private readonly churchModuleRepository: ChurchModuleRepository;
  private readonly churchRepository: ChurchRepository;
  private readonly cycleRepository: CycleRepository;
  private readonly platformSettingsRepository: PlatformSettingsRepository;
  private readonly runningTimeBlockReader: IRunningTimeBlockReader;
  private readonly unitOfWork: UnitOfWork;
  private readonly billing: IModuleSwitchBilling;
  private readonly switchableModules: readonly string[];
  private readonly defaultMaxWaitHours: number;
  private readonly applyLockWaitMs: number;

  constructor({
    authorityManager,
    churchAccessRepository,
    churchModuleRepository,
    churchRepository,
    cycleRepository,
    platformSettingsRepository,
    runningTimeBlockReader,
    unitOfWork,
    billing,
    switchableModules,
    config,
  }: DbChurchModuleManagerDependencies) {
    this.authorityManager = authorityManager;
    this.churchAccessRepository = churchAccessRepository;
    this.churchModuleRepository = churchModuleRepository;
    this.churchRepository = churchRepository;
    this.cycleRepository = cycleRepository;
    this.unitOfWork = unitOfWork;
    this.billing = billing;
    this.platformSettingsRepository = platformSettingsRepository;
    this.runningTimeBlockReader = runningTimeBlockReader;
    this.switchableModules = switchableModules;
    const { defaultMaxWaitHours, applyLockWaitMs } = config.moduleTurnOff;
    this.defaultMaxWaitHours = defaultMaxWaitHours;
    this.applyLockWaitMs = applyLockWaitMs;
  }

  getModules(input: GetChurchModulesInput): Promise<ChurchModulesView> {
    return this.readView(input);
  }

  async update({
    churchId,
    actorId,
    changes,
    acceptedTermsVersion,
    logError,
  }: UpdateChurchModulesRequest): Promise<UpdateChurchModulesOutcome> {
    const { switchableModules } = this;
    if (!changes.every(({ module }) => switchableModules.includes(module))) {
      return { kind: 'not-switchable' };
    }
    return this.unitOfWork.run(async (tx) => {
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      if (!(await this.mayChange({ churchId, actorId, tx }))) {
        return { kind: 'forbidden' };
      }
      // Anyone else's accepted version is ignored.
      const accepted =
        acceptedTermsVersion !== undefined &&
        (await this.isOwner({ churchId, actorId, tx }))
          ? acceptedTermsVersion
          : undefined;
      const repository = this.churchModuleRepository;
      const stored = await repository.list({ churchId, tx });
      const stateOf = (module: string) =>
        stored.find((state) => state.module === module);
      // A turn-off that already waits is neither asked for again nor cancelled.
      const needed = changes.filter(({ module, isOn }) => {
        const state = stateOf(module);
        return isOn ? !state?.isOn : state?.isOn && !state.turningOff;
      });
      const at = now();
      // Billing first: a change after midnight never alters the month's Bill.
      const cleared =
        needed.length > 0
          ? await this.clearBeforeChange({ churchId, at, tx })
          : null;
      if (cleared?.kind === 'refused') {
        return { kind: 'bill-not-issued', reason: cleared.reason };
      }
      const { billing } = this;
      const asked = (module: string) => ({ churchId, module, at, tx });
      for (const { module, isOn } of needed) {
        if (!isOn) continue;
        const answer = await billing.mayTurnOn({
          ...asked(module),
          acceptedTermsVersion: accepted,
        });
        if (!answer.allowed) {
          return { kind: 'refused', module, reason: answer.reason };
        }
      }
      const turnOffs = needed.filter(({ isOn }) => !isOn);
      const isRunning =
        turnOffs.length > 0 &&
        (await this.runningTimeBlockReader.isAnyRunning({ churchId, at, tx }));
      const earliestOf = new Map<string, Instant>();
      for (const { module } of turnOffs) {
        const earliest = await billing.findEarliestTurnOff(asked(module));
        earliestOf.set(module, earliest);
      }
      const waits = (earliest: Instant) =>
        isRunning || compareInstants({ left: earliest, right: at }) > 0;
      const waitMs = [...earliestOf.values()].some(waits)
        ? await this.findMaxTurnOffWaitMs({ logError, tx })
        : 0;
      const correlationId = crypto.randomUUID();
      if (accepted !== undefined) {
        const acceptance = { churchId, actorId, correlationId, at, tx };
        await billing.acceptTerms({ ...acceptance, version: accepted });
      }
      for (const { module, isOn } of needed) {
        if (!cleared) break;
        const { clearance } = cleared;
        const change = {
          churchId,
          module,
          actorId,
          correlationId,
          at,
          clearance,
          tx,
        };
        const earliest = earliestOf.get(module);
        if (isOn) {
          await repository.saveOn(change);
          await billing.onTurnedOn(asked(module));
        } else if (earliest && waits(earliest)) {
          const latestAt = addMilliseconds({
            instant: earliest,
            milliseconds: waitMs,
          });
          await repository.saveTurnOffRequest({
            ...change,
            appliesNotBefore: earliest,
            latestAt,
          });
        } else await repository.saveOff(change);
      }
      const view = await this.readView({ churchId, actorId, tx });
      return { kind: 'applied', view };
    });
  }

  async cancelTurnOff({
    churchId,
    actorId,
    module,
  }: CancelModuleTurnOffRequest): Promise<CancelModuleTurnOffOutcome> {
    if (!this.switchableModules.includes(module)) {
      return { kind: 'not-switchable' };
    }
    return this.unitOfWork.run(async (tx) => {
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      if (!(await this.mayChange({ churchId, actorId, tx }))) {
        return { kind: 'forbidden' };
      }
      const stored = await this.churchModuleRepository.list({ churchId, tx });
      const state = stored.find((row) => row.module === module);
      if (!state?.turningOff) return { kind: 'not-pending' };
      const at = now();
      const cleared = await this.clearBeforeChange({ churchId, at, tx });
      if (cleared.kind === 'refused') {
        return { kind: 'bill-not-issued', reason: cleared.reason };
      }
      const { clearance } = cleared;
      await this.churchModuleRepository.saveTurnOffCancellation({
        churchId,
        module,
        actorId,
        correlationId: crypto.randomUUID(),
        at,
        clearance,
        tx,
      });
      return { kind: 'applied' };
    });
  }

  applyTurnOffs({ churchId }: ApplyModuleTurnOffsInput): Promise<void> {
    return this.unitOfWork.run(async (tx) => {
      // A Church whose lock is held for long fails here instead of holding up
      // every other Church's turn-off.
      await this.churchAccessRepository.lockChurch({
        churchId,
        maxWaitMs: this.applyLockWaitMs,
        tx,
      });
      const stored = await this.churchModuleRepository.list({ churchId, tx });
      if (!stored.some(({ turningOff }) => turningOff)) return;
      const at = now();
      const isRunning = await this.runningTimeBlockReader.isAnyRunning({
        churchId,
        at,
        tx,
      });
      const applying = stored.filter(({ turningOff }) => {
        if (!turningOff) return false;
        const { appliesNotBefore, latestAt } = turningOff;
        const isDue = compareInstants({ left: latestAt, right: at }) <= 0;
        const isEarly =
          compareInstants({ left: appliesNotBefore, right: at }) > 0;
        return isDue || !(isEarly || isRunning);
      });
      if (applying.length === 0) return;
      const cleared = await this.clearBeforeChange({ churchId, at, tx });
      // It keeps waiting, and the job's next run tries again.
      if (cleared.kind === 'refused') {
        throw new ModulesChangeRefusedError({ reason: cleared.reason });
      }
      const { clearance } = cleared;
      const correlationId = crypto.randomUUID();
      for (const { module, turningOff } of applying) {
        const actorId = turningOff?.requestedById ?? null;
        const change = {
          churchId,
          module,
          actorId,
          correlationId,
          at,
          clearance,
          tx,
        };
        await this.churchModuleRepository.saveOff(change);
        // Only a turn-off that waited gets here: it applies later than asked.
        await this.billing.onTurnOffApplied({ churchId, module, at, tx });
      }
    });
  }

  /**
   * Asks Billing "before this Church's Modules change" and, once it is ready,
   * makes the clearance every write of the Church's Modules requires. The only
   * place a clearance is made (the module-writes guard).
   */
  private async clearBeforeChange({
    churchId,
    at,
    tx,
  }: ClearBeforeChangeInput): Promise<ModulesChangeClearanceAnswer> {
    const answer = await this.billing.beforeModulesChange({ churchId, at, tx });
    if (!answer.ready) return { kind: 'refused', reason: answer.reason };
    return { kind: 'cleared', clearance: clearModulesChange({ churchId, tx }) };
  }

  /** How long after its earliest a turn-off that waits applies at the latest. */
  private async findMaxTurnOffWaitMs({
    logError,
    tx,
  }: FindMaxTurnOffWaitInput): Promise<number> {
    const stored =
      await this.platformSettingsRepository.findModuleTurnOffMaxWait({ tx });
    const { waitHours, isInvalid } = parseWaitHours({
      stored,
      defaultHours: this.defaultMaxWaitHours,
    });
    if (isInvalid) {
      // Never the value: it is free-form operator input.
      logError(
        `[ChurchModules] module_turn_off_max_wait is not a whole number of hours from 1 to ${MAX_WAIT_HOURS}; using ${waitHours}`,
      );
    }
    return waitHours * HOUR_MS;
  }

  private async readView({
    churchId,
    actorId,
    tx,
  }: ReadChurchModulesInput): Promise<ChurchModulesView> {
    const stored = await this.churchModuleRepository.list({ churchId, tx });
    const { timezone: timeZone } = await this.churchRepository.getById({
      id: churchId,
      tx,
    });
    const churchToday = today({ instant: now(), timeZone });
    const openCycles = await this.cycleRepository.list({
      churchId,
      states: ['open'],
      from: toDateColumn({ day: churchToday }),
      tx,
    });
    const { switchableModules: modules } = this;
    const {
      memberCount,
      memberRange,
      modules: prices,
    } = await this.billing.findListPrices({ churchId, modules, at: now(), tx });
    const trials = await this.billing.findTrials({ churchId, modules, tx });
    const terms = await this.billing.findTerms({ churchId, at: now(), tx });
    const mayAccept = await this.isOwner({ churchId, actorId, tx });
    return {
      memberCount,
      memberRange,
      modules: modules.map((module, index) => {
        // No record means off.
        const state = stored.find((row) => row.module === module);
        const { isOn = false, turningOff = null } = state ?? {};
        return {
          module,
          isOn,
          turningOff: turningOff && {
            requestedAt: turningOff.requestedAt,
            appliesNotBefore: turningOff.appliesNotBefore,
            latestAt: turningOff.latestAt,
          },
          listPriceReais: prices[index]?.priceReais ?? null,
          trial: trials[index]?.trial ?? null,
          chargeableFrom: trials[index]?.chargeableFrom ?? null,
        };
      }),
      openCycles: openCycles.map(({ name, endDate }) => ({ name, endDate })),
      terms: terms && { ...terms, mayAccept },
    };
  }

  /** Only the Owner holds `core:ownership.change`: Admins are withheld it. */
  private async isOwner({
    churchId,
    actorId,
    tx,
  }: IsOwnerInput): Promise<boolean> {
    const decision = await this.authorityManager.decidePermission({
      churchId,
      userId: actorId,
      question: { permission: 'core:ownership.change', record: { churchId } },
      tx,
    });
    return decision.allowed;
  }

  private async mayChange({
    churchId,
    actorId,
    tx,
  }: MayChangeModulesInput): Promise<boolean> {
    const decision = await this.authorityManager.decidePermission({
      churchId,
      userId: actorId,
      question: { permission: 'core:modules.change', record: { churchId } },
      tx,
    });
    return decision.allowed;
  }
}
