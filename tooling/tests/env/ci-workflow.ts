import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** The parsed `.github/workflows/ci.yml` the CI lane tests assert on. */

export interface WorkflowStep {
  'continue-on-error'?: boolean;
  env?: Record<string, string>;
  id?: string;
  if?: string;
  name?: string;
  run?: string;
  shell?: string;
  uses?: string;
  with?: Record<string, string>;
  'working-directory'?: string;
  'timeout-minutes'?: number;
}

export interface WorkflowService {
  image?: string;
  env?: Record<string, string>;
  options?: string;
  ports?: string[];
}

export interface WorkflowJob {
  container?: string;
  defaults?: {
    run?: {
      shell?: string;
    };
  };
  env?: Record<string, string>;
  if?: string;
  name?: string;
  needs?: string[];
  services?: Record<string, WorkflowService>;
  steps: WorkflowStep[];
  'timeout-minutes'?: number;
}

export interface WorkflowTrigger {
  branches?: string[];
  paths?: string[];
  'paths-ignore'?: string[];
}

export interface Workflow {
  on: Record<string, WorkflowTrigger | null>;
  jobs: Record<string, WorkflowJob>;
}

export const ROOT = resolve(import.meta.dir, '../../..');

export const workflow = Bun.YAML.parse(
  readFileSync(resolve(ROOT, '.github/workflows/ci.yml'), 'utf8'),
) as Workflow;

export const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1']);
