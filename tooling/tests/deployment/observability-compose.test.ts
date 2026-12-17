import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { appConfig } from '../../../packages/app-config/src/index';
import { ROOT } from '../env/ci-workflow';

/**
 * #920: the VPS and the homelab ship logs with the same Alloy config, pasted
 * into each Dokploy compose. Host-specific values (the Loki URL, the UI
 * address) live in each service's environment and command, never the config.
 */

interface ComposeConfig {
  content: string;
}

interface ObservabilityCompose {
  configs: Record<string, ComposeConfig>;
}

function readCompose(file: string): ObservabilityCompose {
  const path = resolve(ROOT, 'deployment/observability', file);
  return Bun.YAML.parse(readFileSync(path, 'utf8')) as ObservabilityCompose;
}

const MINUTE_MS = 60_000;

interface AlertModel {
  refId: string;
  expr?: string;
}

interface AlertRule {
  uid: string;
  title: string;
  annotations: { summary: string };
  data: {
    refId: string;
    relativeTimeRange?: { from: number; to: number };
    model: AlertModel;
  }[];
}

interface AlertingConfig {
  groups: { rules: AlertRule[] }[];
}

function alertRule(title: string): AlertRule {
  const homelab = readCompose('homelab.compose.yml');
  const content = homelab.configs['grafana-alerting']?.content ?? '';
  const alerting = Bun.YAML.parse(content) as AlertingConfig;
  const rule = alerting.groups
    .flatMap(({ rules }) => rules)
    .find((candidate) => candidate.title === title);
  if (!rule) throw new Error(`no alert rule titled ${title}`);
  return rule;
}

function lokiExpr(rule: AlertRule): string {
  return rule.data.find(({ refId }) => refId === 'A')?.model.expr ?? '';
}

/** The text a `|= "..."` line filter keeps. */
function matchedText(rule: AlertRule): string {
  return /\|= "([^"]*)"/.exec(lokiExpr(rule))?.[1] ?? '';
}

describe('observability composes', () => {
  it('give the VPS and the homelab Alloy the same config', () => {
    const vps = readCompose('compose.yml');
    const homelab = readCompose('homelab.compose.yml');
    expect(vps.configs.alloy?.content).toBeString();
    expect(vps.configs.alloy?.content).toBe(homelab.configs.alloy?.content);
  });
});

/** The query's window: its `[…m]` range and its time range in seconds. */
function queryWindow(rule: AlertRule): { range: string; fromSeconds: number } {
  const query = rule.data.find(({ refId }) => refId === 'A');
  const range = /\[(\d+m)\]\)\)$/.exec(query?.model.expr ?? '')?.[1] ?? '';
  return { range, fromSeconds: query?.relativeTimeRange?.from ?? 0 };
}

/** A rule without what may differ: name, identifier, texts, matched text, window. */
function comparable(rule: AlertRule): string {
  const { uid: _uid, title: _title, annotations: _annotations, ...rest } = rule;
  const { range, fromSeconds } = queryWindow(rule);
  return JSON.stringify(rest)
    .replace(matchedText(rule), '<matched>')
    .replace(`[${range}]`, '[<window>]')
    .replace(`"from":${fromSeconds},`, '"from":"<window>",');
}

describe('the timed work alert rule (#1722)', () => {
  const outbox = () => alertRule('Production outbox drain failing');
  const timedWork = () => alertRule('Production timed work failing');

  it('keeps the outbox rule as it was', () => {
    expect(outbox().uid).toBe('church-outbox-drain-failing');
    expect(lokiExpr(outbox())).toBe(
      'sum(count_over_time({environment="production", service="server"} |= "[OutboxPoller] drain tick failed" | json | level >= 50 [10m]))',
    );
  });

  it("matches both of Timed work's error lines", () => {
    const filter = matchedText(timedWork());
    expect(filter).toBe('[TimedWork]');
    for (const line of [
      '[TimedWork] job outbox.prune-sent failed 5 times in a row: DrizzleQueryError',
      '[TimedWork] tick failed: Error',
    ]) {
      expect(line.includes(filter)).toBe(true);
    }
  });

  it('differs from the outbox rule only in its name, identifier, texts, matched text and window', () => {
    const rule = timedWork();
    expect(rule.uid).toBe('church-timed-work-failing');
    expect(comparable(rule)).toBe(comparable(outbox()));
    expect(queryWindow(outbox())).toEqual({ range: '10m', fromSeconds: 600 });
    expect(queryWindow(rule)).toEqual({ range: '75m', fromSeconds: 4500 });
  });

  it("outlasts a failing job's longest wait plus its run limit", () => {
    const { backoffCapMinutes, runLimitMs } = appConfig.timedWork;
    const longestGapMs = backoffCapMinutes * MINUTE_MS + runLimitMs;
    const windowMinutes = Number.parseInt(queryWindow(timedWork()).range, 10);
    expect(windowMinutes * MINUTE_MS).toBeGreaterThan(longestGapMs);
  });
});
