import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BillingSwitchRecorder } from '@/modules/billing/application/billing-switch-recorder';
import { OpenLocksWhileOffJob } from '@/modules/billing/application/open-locks-while-off-job';
import type { SettleInput } from '@/modules/billing/domain/contracts/application/bill-settler';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ListChurchesHeldForDebtInput } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';

const AT = parseInstant({ value: '2027-02-03T13:00:00.000Z' });
const CHURCHES = [1, 2, 3].map((number) =>
  ChurchId.from(`00000000-0000-4000-8000-00000000000${number}`),
);

afterEach(() => {
  resetClock();
});

describe('opening the Locks while billing is off (#1912)', () => {
  it('settles every Church, batch after batch, past one that fails, then fails with its error', async () => {
    const broken = new Error('broken');
    const settled: ChurchId[] = [];
    const job = new OpenLocksWhileOffJob({
      churchModuleRepository: {
        listHeldForDebt: async ({
          limit,
          after,
        }: ListChurchesHeldForDebtInput) =>
          CHURCHES.filter((id) => !after || id > after).slice(0, limit),
      },
      billSettler: {
        settle: async ({ churchId }: SettleInput) => {
          if (churchId === CHURCHES[0]) throw broken;
          settled.push(churchId);
          return { kind: 'unlocked' };
        },
      },
      unitOfWork: {
        run: (work) => work({} as never),
        runWith: ({ work }) => work({} as never),
      },
      policy: { applyIntervalMs: 60_000, applyBatchSize: 1 },
    });

    await expect(job.run()).rejects.toBe(broken);

    expect(settled).toEqual(CHURCHES.slice(1));
  });
});

describe('recording the billing switch as the server starts (#1912)', () => {
  const build = (openLocks: { run: () => Promise<void> } | null) => {
    const platformSettingsRepository = {
      saveBillingOff: vi.fn(async () => {}),
      saveBillingBackOn: vi.fn(async () => {}),
    };
    const errorReporter = { report: vi.fn() };
    const recorder = new BillingSwitchRecorder({
      platformSettingsRepository,
      openLocks,
      errorReporter,
    });
    return { recorder, platformSettingsRepository, errorReporter };
  };

  it('on: records only the moment', async () => {
    setTestClock({ instant: AT });
    const { recorder, platformSettingsRepository } = build(null);

    await recorder.recordStart();

    const { saveBillingBackOn, saveBillingOff } = platformSettingsRepository;
    expect(saveBillingBackOn).toHaveBeenCalledExactlyOnceWith({ at: AT });
    expect(saveBillingOff).not.toHaveBeenCalled();
  });

  it('off: still starts when a Lock can’t be opened, and reports it', async () => {
    const error = new Error('broken');
    const { recorder, platformSettingsRepository, errorReporter } = build({
      run: async () => {
        throw error;
      },
    });

    await recorder.recordStart();

    const { saveBillingOff } = platformSettingsRepository;
    expect(saveBillingOff).toHaveBeenCalledOnce();
    expect(errorReporter.report).toHaveBeenCalledExactlyOnceWith({ error });
  });

  it('off: opens nothing and fails the start when the switch can’t be recorded', async () => {
    const run = vi.fn(async () => {});
    const { recorder, platformSettingsRepository } = build({ run });
    const down = new Error('down');
    platformSettingsRepository.saveBillingOff.mockRejectedValue(down);

    await expect(recorder.recordStart()).rejects.toBe(down);

    expect(run).not.toHaveBeenCalled();
  });
});
