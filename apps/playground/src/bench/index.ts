import { browserDeps } from './browserDeps';
import { detectMachine, listCases, runAll, runCase } from './runner';
import { buildCases } from './cases';

export * from './cases';
export * from './runner';

/** Automation hook used by tests/bench (Playwright) and handy from the devtools console. */
export function installBenchApi() {
    (window as any).ultimateAiConnectorBench = {
        machine: (cpuThrottle?: number) => detectMachine(browserDeps, cpuThrottle),
        listCases: async (cpuThrottle?: number) => listCases(await detectMachine(browserDeps, cpuThrottle)),
        runCase: async (caseId: string, options: { cpuThrottle?: number; inputsBaseUrl?: string } = {}) => {
            const machine = await detectMachine(browserDeps, options.cpuThrottle);
            const benchCase = buildCases({ hasWebGPU: true }).find(c => c.id === caseId);
            if (!benchCase) throw new Error(`Unknown benchmark case ${caseId}`);
            return runCase(benchCase, machine, browserDeps, options);
        },
        runAll: async (options: { cpuThrottle?: number } = {}) => runAll(await detectMachine(browserDeps, options.cpuThrottle), browserDeps, options),
    };
}
