import { describe, expect, it } from 'vitest';
import { appConfig, appConfigSchema, withAllParkedOn } from '@/index';

describe('appConfig', () => {
  it('ships with every parked switch off', () => {
    expect(Object.values(appConfig.parked).every((on) => on === false)).toBe(
      true,
    );
  });
});

describe('invitation lifetime policy', () => {
  it('gives a Ministry-only invitation seven days', () => {
    const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
    expect(appConfig.ministryInvitation.ttlMs).toBe(SEVEN_DAYS_MS);
  });
});

describe('availability reminder policy', () => {
  it('lets a Schedule remind once per 24 hours', () => {
    const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
    expect(appConfig.availability.reminderCooldownMs).toBe(
      TWENTY_FOUR_HOURS_MS,
    );
  });
});

describe('withAllParkedOn', () => {
  it('turns every parked switch on and leaves other values untouched', () => {
    const result = withAllParkedOn(appConfig);
    expect(Object.values(result.parked).every((on) => on === true)).toBe(true);
    expect(Object.keys(result.parked)).toEqual(Object.keys(appConfig.parked));
    expect({ ...result, parked: null }).toEqual({ ...appConfig, parked: null });
    expect(appConfig.parked.auditPanel).toBe(false);
  });
});

describe('appConfigSchema', () => {
  it('refuses a blank app name', () => {
    expect(
      appConfigSchema.safeParse({ ...appConfig, appName: '  ' }).success,
    ).toBe(false);
  });

  it('takes an optional platform site URL and refuses a non-URL', () => {
    const withSite = { ...appConfig, platformSiteUrl: 'https://platform.test' };
    expect(appConfigSchema.safeParse(appConfig).success).toBe(true);
    expect(appConfigSchema.safeParse(withSite).success).toBe(true);
    expect(
      appConfigSchema.safeParse({ ...appConfig, platformSiteUrl: 'nope' })
        .success,
    ).toBe(false);
  });

  it('requires a privacy email and refuses one that is not an address', () => {
    const { privacyEmail: _, ...withoutPrivacyEmail } = appConfig;
    expect(appConfigSchema.safeParse(withoutPrivacyEmail).success).toBe(false);
    expect(
      appConfigSchema.safeParse({ ...appConfig, privacyEmail: 'nope' }).success,
    ).toBe(false);
  });

  it('takes no support email, and refuses one that is not an address', () => {
    const parse = (supportEmail: string | null) =>
      appConfigSchema.safeParse({ ...appConfig, supportEmail }).success;
    expect(parse(null)).toBe(true);
    expect(parse('ajuda@platform.test')).toBe(true);
    expect(parse('nope')).toBe(false);
  });

  it('refuses a zero or negative TTL', () => {
    const zero = { ...appConfig, churchInvitation: { ttlMs: 0 } };
    const negative = { ...appConfig, churchInvitation: { ttlMs: -1 } };
    expect(appConfigSchema.safeParse(zero).success).toBe(false);
    expect(appConfigSchema.safeParse(negative).success).toBe(false);
  });

  it('refuses a non-integer cap', () => {
    const fractional = {
      ...appConfig,
      invitationResend: { ...appConfig.invitationResend, dailyCap: 1.5 },
    };
    expect(appConfigSchema.safeParse(fractional).success).toBe(false);
  });

  it('refuses a non-boolean parked switch', () => {
    const bad = {
      ...appConfig,
      parked: { ...appConfig.parked, auditPanel: 1 },
    };
    expect(appConfigSchema.safeParse(bad).success).toBe(false);
  });
});

describe('locale config', () => {
  it('defaults to pt-BR, with the cookie and lang override names', () => {
    expect(appConfig.defaultLocale).toBe('pt-BR');
    expect(appConfig.localeCookieName).toBe('church_locale');
    expect(appConfig.localeQueryParam).toBe('lang');
  });

  it('refuses a locale outside en and pt-BR', () => {
    const bad = { ...appConfig, defaultLocale: 'fr' };
    expect(appConfigSchema.safeParse(bad).success).toBe(false);
  });
});

describe('notifications config', () => {
  it('defaults both sinks on and polls every two minutes', () => {
    expect(appConfig.notifications.email.enabled).toBe(true);
    expect(appConfig.notifications.inbox.enabled).toBe(true);
    expect(appConfig.notifications.pollIntervalMs).toBe(2 * 60 * 1000);
  });

  it('refuses a zero poll interval', () => {
    const bad = {
      ...appConfig,
      notifications: { ...appConfig.notifications, pollIntervalMs: 0 },
    };
    expect(appConfigSchema.safeParse(bad).success).toBe(false);
  });
});

describe('undo window policy', () => {
  it('holds a reversible change for 10 seconds by default', () => {
    expect(appConfig.undoWindow.lengthMs).toBe(10_000);
  });

  it('refuses a zero, negative or fractional length', () => {
    for (const lengthMs of [0, -1000, 2.5]) {
      expect(
        appConfigSchema.safeParse({ ...appConfig, undoWindow: { lengthMs } })
          .success,
      ).toBe(false);
    }
  });
});

describe('timed work config', () => {
  it('polls every 10 seconds, limits a run to 10 minutes, waits at most 60 minutes to retry and reports at 5 failures', () => {
    expect(appConfig.timedWork).toEqual({
      pollIntervalMs: 10_000,
      runLimitMs: 10 * 60 * 1000,
      backoffCapMinutes: 60,
      reportAfterFailures: 5,
    });
  });

  it('refuses a zero or fractional number', () => {
    for (const timedWork of [
      { ...appConfig.timedWork, pollIntervalMs: 0 },
      { ...appConfig.timedWork, runLimitMs: 1.5 },
      { ...appConfig.timedWork, backoffCapMinutes: -60 },
      { ...appConfig.timedWork, reportAfterFailures: 0 },
    ]) {
      expect(
        appConfigSchema.safeParse({ ...appConfig, timedWork }).success,
      ).toBe(false);
    }
  });
});

describe('module retention config', () => {
  it('looks at the off Modules every hour, 10 at a time, waiting at most 5 seconds for each lock', () => {
    expect(appConfig.moduleRetention).toEqual({
      intervalMs: 60 * 60 * 1000,
      batchSize: 10,
      lockWaitMs: 5 * 1000,
    });
  });

  it('refuses a zero or fractional number', () => {
    for (const moduleRetention of [
      { ...appConfig.moduleRetention, intervalMs: 0 },
      { ...appConfig.moduleRetention, batchSize: 1.5 },
      { ...appConfig.moduleRetention, lockWaitMs: -1000 },
    ]) {
      expect(
        appConfigSchema.safeParse({ ...appConfig, moduleRetention }).success,
      ).toBe(false);
    }
  });
});

describe('outbox sent pruning', () => {
  it('prunes sent rows every hour, keeping them 30 days', () => {
    expect(appConfig.outbox.sentPruneIntervalMs).toBe(60 * 60 * 1000);
    expect(appConfig.outbox.sentRetentionMs).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it('empties failed rows 30 days after their last try', () => {
    expect(appConfig.outbox.failedRetentionMs).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it('refuses a zero, negative or fractional prune interval', () => {
    for (const sentPruneIntervalMs of [0, -1000, 1.5]) {
      const outbox = { ...appConfig.outbox, sentPruneIntervalMs };
      expect(appConfigSchema.safeParse({ ...appConfig, outbox }).success).toBe(
        false,
      );
    }
  });
});

describe('billing config', () => {
  it('ships a 30-day Trial, the billing job intervals, the payment webhook limits and Pix Automático off', () => {
    expect(appConfig.billing).toEqual({
      trialDays: 30,
      trialNoticeDays: [7, 1],
      trialNoticeIntervalMs: 60 * 60 * 1000,
      courtesyNoticeIntervalMs: 60 * 60 * 1000,
      memberCountIntervalMs: 6 * 60 * 60 * 1000,
      rangeApproachingRatio: 0.9,
      issueBillsIntervalMs: 15 * 60 * 1000,
      createChargesIntervalMs: 60 * 1000,
      processPaymentEventsIntervalMs: 60 * 1000,
      reconcileIntervalMs: 24 * 60 * 60 * 1000,
      reconcileReversalDays: 180,
      cleanProviderIntervalMs: 60 * 1000,
      notifyBillsIssuedIntervalMs: 60 * 1000,
      providerRunLimitMs: 2 * 60 * 1000,
      billIssuedFallbackHours: 6,
      pixAutomaticEnabled: false,
      pixAutomaticRetryDays: [1, 3, 6],
      checkPixAutomaticIntervalMs: 60 * 60 * 1000,
      applyGraceIntervalMs: 60 * 1000,
      issueInvoicesIntervalMs: 10 * 60 * 1000,
      checkInvoicesIntervalMs: 24 * 60 * 60 * 1000,
      notifyPaymentsConfirmedIntervalMs: 60 * 1000,
      paymentWebhook: {
        path: '/webhooks/payments/asaas',
        windowMs: 60 * 1000,
        maxRequests: 600,
      },
    });
  });

  it('refuses a ratio outside 0 to 1 and a zero or fractional interval or notice day', () => {
    for (const change of [
      { rangeApproachingRatio: 0 },
      { rangeApproachingRatio: 1.1 },
      { memberCountIntervalMs: 0 },
      { memberCountIntervalMs: 1.5 },
      { trialNoticeDays: [0] },
      { trialNoticeDays: [1.5] },
      { trialNoticeIntervalMs: 0 },
      { courtesyNoticeIntervalMs: 0 },
    ]) {
      const billing = { ...appConfig.billing, ...change };
      expect(appConfigSchema.safeParse({ ...appConfig, billing }).success).toBe(
        false,
      );
    }
  });
});

describe('Pix Automático config', () => {
  it('ships off, retrying a failed attempt 1, 3 and 6 days after its due day, checked hourly', () => {
    expect(appConfig.billing.pixAutomaticEnabled).toBe(false);
    expect(appConfig.billing.pixAutomaticRetryDays).toEqual([1, 3, 6]);
    expect(appConfig.billing.checkPixAutomaticIntervalMs).toBe(60 * 60 * 1000);
  });

  it('refuses retry days that are none, more than three, past 7, out of order or repeated', () => {
    for (const pixAutomaticRetryDays of [
      [],
      [1, 2, 3, 4],
      [1, 3, 8],
      [3, 1],
      [1, 1],
      [0, 3],
      [1.5],
    ]) {
      const billing = { ...appConfig.billing, pixAutomaticRetryDays };
      expect(appConfigSchema.safeParse({ ...appConfig, billing }).success).toBe(
        false,
      );
    }
  });

  it('refuses a setting that is not a boolean', () => {
    const billing = { ...appConfig.billing, pixAutomaticEnabled: 'on' };
    expect(appConfigSchema.safeParse({ ...appConfig, billing }).success).toBe(
      false,
    );
  });
});
