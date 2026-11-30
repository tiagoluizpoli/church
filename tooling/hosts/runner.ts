import { spawn } from 'node:child_process';
import type { Machine } from './hosts-config';

/**
 * Runs a probe's shell script on a machine: here with `bash -c`, or over ssh
 * in a login shell (`bash -lc`), so a remote probe sees the PATH and tools a
 * worker started there would. Every call shares the machine's deadline.
 */

export interface RunResult {
  /** The exit status; null when the script was stopped at the deadline. */
  status: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

export interface Runner {
  /** True when the machine is reached over ssh. */
  remote: boolean;
  run(script: string): Promise<RunResult>;
}

/** ssh's own exit status when it can't connect or authenticate. */
export const SSH_FAILED = 255;

const CONNECT_TIMEOUT_SECONDS = 10;
// A login shell may print a banner first; output starts after this line.
const MARKER = '__church_hosts_check__';

export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

interface SpawnInput {
  command: string;
  args: string[];
  deadline: number;
}

function runUntil({ command, args, deadline }: SpawnInput): Promise<RunResult> {
  return new Promise((resolvePromise) => {
    const remaining = Math.max(deadline - performance.now(), 0);
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, remaining);
    child.on('error', (error) => {
      clearTimeout(timer);
      resolvePromise({ status: 127, stdout, stderr: error.message, timedOut });
    });
    child.on('close', (status) => {
      clearTimeout(timer);
      const start = stdout.indexOf(`${MARKER}\n`);
      const output =
        start === -1 ? stdout : stdout.slice(start + MARKER.length + 1);
      resolvePromise({
        status: timedOut ? null : status,
        stdout: output,
        stderr,
        timedOut,
      });
    });
  });
}

interface RunnerInput {
  machine: Machine;
  /** performance.now() milliseconds after which every call here is stopped. */
  deadline: number;
}

export function createRunner({ machine, deadline }: RunnerInput): Runner {
  if (machine.kind === 'local') {
    return {
      remote: false,
      run: (script) =>
        runUntil({
          command: 'bash',
          args: ['-c', `echo ${MARKER}\n${script}`],
          deadline,
        }),
    };
  }
  return {
    remote: true,
    run: (script) =>
      runUntil({
        command: 'ssh',
        args: [
          '-o',
          'BatchMode=yes',
          '-o',
          `ConnectTimeout=${CONNECT_TIMEOUT_SECONDS}`,
          machine.ssh,
          'bash',
          '-lc',
          shellQuote(`echo ${MARKER}\n${script}`),
        ],
        deadline,
      }),
  };
}
