import {
  addMilliseconds,
  type Instant,
  now,
  toDateColumn,
  today,
} from '@lunalabs/time';
import type { IAuthorityManager } from '../domain/contracts/application/authority-manager';
import type {
  ApplyModuleTurnOffsInput,
  AskAutomaticTurnOffsInput,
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
  RequestLockInput,
  TurnOffAutomaticallyInput,
  UnlockAnswer,
  UnlockInput,
  UpdateChurchModulesOutcome,
  UpdateChurchModulesRequest,
} from '../domain/contracts/application/church-module-manager';
import type { ModuleRetentionShare } from '../domain/contracts/application/module-retention-share';
import type { IModuleSwitchBilling } from '../domain/contracts/application/module-switch-billing';
import type { IRunningTimeBlockReader } from '../domain/contracts/application/running-time-block-reader';
import type { ChurchRepository } from '../domain/contracts/infrastructure/church.repository';
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '../domain/contracts/infrastructure/church-module.repository';
import type { CycleRepository } from '../domain/contracts/infrastructure/cycle.repository';
import type { PlatformSettingsRepository } from '../domain/contracts/infrastructure/platform-settings.repository';
import type { ChurchModule } from '../domain/entities/church-module';
import { ModulesChangeRefusedError } from '../domain/errors/modules-change-refused';
import { clearModulesChange } from '../domain/services/modules/modules-change-clearance';
import type { ModulesChangeClearance } from '../domain/services/modules/modules-change-clearance.types';
import {
  isDue,
  isHeldByLock,
  isIdle,
  planRun,
  turningOffOf,
} from '../domain/services/modules/turn-off-plan';
import { retentionViewOf } from '../domain/services/retention/retention-rule';
import { parseRetentionMonths } from '../domain/services/retention/retention-settings';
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
  private readonly retentionShares: readonly ModuleRetentionShare[];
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
    retentionShares,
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
    this.retentionShares = retentionShares;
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
      // A turn-off that already waits is neither asked for again nor cancelled.
      const neededIn = (stored: ChurchModule[]) =>
        changes.filter(({ module, isOn }) => {
          const state = stored.find((row) => row.module === module);
          return isOn ? !state?.isOn : state?.isOn && !state.turningOff;
        });
      const at = now();
      // Billing first: a change after midnight never alters the month's Bill.
      const cleared =
        neededIn(await repository.list({ churchId, tx })).length > 0
          ? await this.clearBeforeChange({ churchId, at, tx })
          : null;
      if (cleared?.kind === 'refused') {
        return { kind: 'bill-not-issued', reason: cleared.reason };
      }
      // Read again: Billing's answer may have asked a turn-off itself.
      const needed = cleared
        ? neededIn(await repository.list({ churchId, tx }))
        : [];
      const { billing } = this;
      const asked = (module: string) => ({ churchId, module, at, tx });
      for (const { module, isOn } of needed) {
        if (!isOn) continue;
        const answer = await billing.mayTurnOn({
          ...asked(module),
          acceptedTermsVersion: accepted,
        });
        if (!answer.allowed) {
          // Only one who may see the Church's billing is told a Bill is overdue.
          const hidesBilling =
            answer.reason === 'BILL_OVERDUE' &&
            !(await billing.maySeeBilling({ churchId, actorId, tx }));
          const reason = hidesBilling
            ? 'MODULE_TURN_ON_BLOCKED'
            : answer.reason;
          return { kind: 'refused', module, reason };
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
        isRunning || !isDue({ from: earliest, at });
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
          // Due now, this request is the first look to find it so; else the
          // job's first due run sets it.
          const latestAt = isDue({ from: earliest, at })
            ? addMilliseconds({ instant: at, milliseconds: waitMs })
            : null;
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
      // Refused before the clearance: a refused cancel issues no Bill.
      const isAutomatic = state.turningOff.kind === 'automatic';
      if (isAutomatic || isHeldByLock({ state, at })) {
        const maySeeBilling = await this.billing.maySeeBilling({
          churchId,
          actorId,
          tx,
        });
        return {
          kind: isAutomatic ? 'automatic' : 'held-by-lock',
          maySeeBilling,
        };
      }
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
      const repository = this.churchModuleRepository;
      const at = now();
      const stored = await repository.list({ churchId, tx });
      const isWaiting = ({ turningOff, lockWaiting }: ChurchModule) =>
        (turningOff && isDue({ from: turningOff.appliesNotBefore, at })) ||
        lockWaiting;
      if (!stored.some(isWaiting)) return;
      const isRunning = await this.runningTimeBlockReader.isAnyRunning({
        churchId,
        at,
        tx,
      });
      // This first read only answers "anything to do?".
      if (isIdle(planRun({ stored, at, isRunning }))) return;
      const cleared = await this.clearBeforeChange({ churchId, at, tx });
      // It keeps waiting, and the job's next run tries again.
      if (cleared.kind === 'refused') {
        throw new ModulesChangeRefusedError({ reason: cleared.reason });
      }
      const { clearance } = cleared;
      // Read again: issuing the 1st's Bill may have asked Billing's automatic
      // turn-off, which then applies alone, the waiting Lock never.
      const { applyingOffs, capping, applyingLocks } = planRun({
        stored: await repository.list({ churchId, tx }),
        at,
        isRunning,
      });
      const state = { churchId, at, clearance, tx };
      if (capping.length > 0) {
        const waitMs = await this.findMaxTurnOffWaitMs({ tx });
        const latestAt = addMilliseconds({ instant: at, milliseconds: waitMs });
        for (const { module } of capping) {
          const change = { ...state, module, latestAt };
          await repository.saveTurnOffLatest(change);
        }
      }
      const correlationId = crypto.randomUUID();
      for (const { module, turningOff } of applyingOffs) {
        if (!turningOff) continue;
        const actorId = turningOff.requestedById;
        const change = { ...state, module, actorId, correlationId };
        await repository.saveOff(change);
        // Only a turn-off that waited gets here: it applies later than asked.
        const { kind } = turningOff;
        await this.billing.onTurnOffApplied({ churchId, module, kind, at, tx });
      }
      for (const { module } of applyingLocks) {
        await repository.saveLocked({ ...state, module });
        await this.billing.onLockApplied({ churchId, module, at, tx });
      }
    });
  }

  async requestLock({ churchId, at, tx }: RequestLockInput): Promise<void> {
    await this.churchAccessRepository.lockChurch({ churchId, tx });
    const stored = await this.churchModuleRepository.list({ churchId, tx });
    const asking = stored.filter(
      ({ isOn, lockedSince, lockWaiting }) =>
        isOn && !lockedSince && !lockWaiting,
    );
    if (asking.length === 0) return;
    const clearance = await this.clearForBilling({ churchId, at, tx });
    // Asking is the first run that finds the Lock due: the cap counts from now.
    const waitMs = await this.findMaxTurnOffWaitMs({ tx });
    const latestAt = addMilliseconds({ instant: at, milliseconds: waitMs });
    for (const { module } of asking) {
      await this.churchModuleRepository.saveLockRequest({
        churchId,
        module,
        at,
        latestAt,
        clearance,
        tx,
      });
    }
  }

  async unlock({ churchId, at, tx }: UnlockInput): Promise<UnlockAnswer> {
    await this.churchAccessRepository.lockChurch({ churchId, tx });
    const stored = await this.churchModuleRepository.list({ churchId, tx });
    const hadLock = stored.some(({ lockedSince }) => lockedSince !== null);
    const clearing = stored.filter(
      ({ lockedSince, lockWaiting, turningOff }) =>
        lockedSince || lockWaiting || turningOff?.kind === 'automatic',
    );
    if (clearing.length === 0) return { hadLock };
    const clearance = await this.clearForBilling({ churchId, at, tx });
    for (const { module } of clearing) {
      const change = { churchId, module, at, clearance, tx };
      await this.churchModuleRepository.saveUnlocked(change);
    }
    return { hadLock };
  }

  async turnOffAutomatically({
    churchId,
    modules,
    at,
    tx,
  }: TurnOffAutomaticallyInput): Promise<void> {
    await this.churchAccessRepository.lockChurch({ churchId, tx });
    const stored = await this.churchModuleRepository.list({ churchId, tx });
    if (turningOffOf({ stored, modules }).length === 0) return;
    // Its issue-first question may ask these itself; asking twice writes once.
    const clearance = await this.clearForBilling({ churchId, at, tx });
    await this.askAutomaticTurnOffs({ churchId, modules, at, clearance, tx });
  }

  /**
   * Asks each Module named, if on with no turn-off waiting, to turn off
   * automatically from now: asking it is the first look that finds it due.
   * One already waiting keeps its own turn-off, and its kind.
   */
  private async askAutomaticTurnOffs({
    churchId,
    modules,
    at,
    clearance,
    tx,
  }: AskAutomaticTurnOffsInput): Promise<void> {
    const stored = await this.churchModuleRepository.list({ churchId, tx });
    const turning = turningOffOf({ stored, modules });
    if (turning.length === 0) return;
    const waitMs = await this.findMaxTurnOffWaitMs({ tx });
    const latestAt = addMilliseconds({ instant: at, milliseconds: waitMs });
    for (const { module } of turning) {
      await this.churchModuleRepository.saveAutomaticTurnOffRequest({
        churchId,
        module,
        at,
        latestAt,
        clearance,
        tx,
      });
    }
  }

  /** A Billing command's clearance; one Billing refuses fails the command. */
  private async clearForBilling(
    input: ClearBeforeChangeInput,
  ): Promise<ModulesChangeClearance> {
    const cleared = await this.clearBeforeChange(input);
    if (cleared.kind === 'refused') {
      throw new ModulesChangeRefusedError({ reason: cleared.reason });
    }
    return cleared.clearance;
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
    const clearance = clearModulesChange({ churchId, tx });
    const modules = answer.turnOffAutomatically ?? [];
    if (modules.length > 0) {
      await this.askAutomaticTurnOffs({ churchId, modules, at, clearance, tx });
    }
    return { kind: 'cleared', clearance };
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
      logError?.(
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
      oldestFirst: true,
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
    const waitMs = await this.findMaxTurnOffWaitMs({ tx });
    // An unusable value reads as the default; the job reports it.
    const storedMonths =
      await this.platformSettingsRepository.findModuleRetentionMonths({ tx });
    const { months: retentionMonths } = parseRetentionMonths({
      stored: storedMonths,
    });
    const retained = this.retentionShares.map((share) => share.module);
    const turnOnBlocked = await this.billing.isTurnOnBlocked({
      churchId,
      at: now(),
      tx,
    });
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
            kind: turningOff.kind,
            requestedAt: turningOff.requestedAt,
            appliesNotBefore: turningOff.appliesNotBefore,
            // The planned time until the first due run sets it.
            latestAt:
              turningOff.latestAt ??
              addMilliseconds({
                instant: turningOff.appliesNotBefore,
                milliseconds: waitMs,
              }),
          },
          locked: Boolean(state?.lockedSince),
          lockWaiting: Boolean(state?.lockWaiting),
          listPriceReais: prices[index]?.priceReais ?? null,
          rangePrices: prices[index]?.rangePrices ?? [],
          trial: trials[index]?.trial ?? null,
          chargeableFrom: trials[index]?.chargeableFrom ?? null,
          dataRetention: retentionViewOf({
            hasShare: retained.includes(module),
            record: state ?? null,
            months: retentionMonths,
            timeZone,
            at: now(),
          }),
          free: trials[index]?.free ?? null,
        };
      }),
      openCycles: openCycles.map(({ name, endDate }) => ({ name, endDate })),
      terms: terms && { ...terms, mayAccept },
      turnOnBlocked,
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
