import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

export const REPO_ROOT = path.resolve(__dirname, '../..');

export function dockerAvailable(): boolean {
    return spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;
}

export interface RunOptions {
    image?: string;
    memoryMB?: number;
    cpus?: number;
    env?: Record<string, string>;
    args?: string[];
    timeoutMs?: number;
}

/** Run a command in a throwaway container with the repo mounted read-only at the same path. */
export function dockerRun(command: string[], options: RunOptions = {}): string {
    const args = ['run', '--rm', '-v', `${REPO_ROOT}:${REPO_ROOT}:ro`, '-w', REPO_ROOT];
    if (options.memoryMB) args.push(`--memory=${options.memoryMB}m`, `--memory-swap=${options.memoryMB}m`);
    if (options.cpus) args.push(`--cpus=${options.cpus}`);
    for (const [key, value] of Object.entries(options.env ?? {})) args.push('-e', `${key}=${value}`);
    args.push(...(options.args ?? []), options.image ?? process.env.ULTIMATE_AI_CONNECTOR_TEST_IMAGE ?? 'node:22-slim', ...command);
    return execFileSync('docker', args, { encoding: 'utf8', timeout: options.timeoutMs ?? 120_000, stdio: ['ignore', 'pipe', 'pipe'] });
}

/** Host resources available for containers (a limit larger than the host cannot be tested). */
export const HOST_MEMORY_MB = os.totalmem() / 1024 / 1024;
export const HOST_CPUS = os.availableParallelism();
