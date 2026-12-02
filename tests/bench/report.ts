import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../bench-results');
const LABELS: Record<string, string> = {
    tokensPerSecond: 'tok/s', estimatedTokensPerSecond: 'est. tok/s', timeToFirstTokenMs: 'TTFT ms', realtimeFactor: '× real time',
    textsPerSecond: 'texts/s', msPerItem: 'ms/item', coldLoadMs: 'cold load ms', warmLoadMs: 'cached load ms', peakMemoryMB: 'memory MB',
};

/** Turn bench-results/results.jsonl into report.md (and the GitHub job summary when in Actions). */
export default function report(): void {
    const file = path.join(DIR, 'results.jsonl');
    if (!existsSync(file)) return;
    const results = readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
    const machine = existsSync(path.join(DIR, 'machine.json')) ? JSON.parse(readFileSync(path.join(DIR, 'machine.json'), 'utf8')) : {};
    const s = machine.summary ?? {};
    const lines = [
        '# ultimate-ai-connector benchmarks',
        '',
        `Machine: tier ${machine.tier} · ${s.browser ?? ''} · GPU ${s.gpu ?? 'unknown'} (${machine.hasWebGPU ? 'hardware WebGPU' : 'no hardware WebGPU'}) · ${s.memoryGB}GB · ${s.cores} cores${machine.cpuThrottle > 1 ? ` · CPU throttled ${machine.cpuThrottle}×` : ''} · ${machine.date}`,
        '',
        '| Category | Model | Device | Tiers | Status | Key metrics | Load (cold / cached) | Memory | Output |',
        '|---|---|---|---|---|---|---|---|---|',
    ];
    for (const r of results) {
        const m = r.metrics ?? {};
        const key = ['tokensPerSecond', 'estimatedTokensPerSecond', 'timeToFirstTokenMs', 'realtimeFactor', 'textsPerSecond', 'msPerItem']
            .filter(k => m[k] !== undefined).map(k => `${m[k]} ${LABELS[k]}`).join(', ');
        const ratio = m.tokensPerSecond && m.estimatedTokensPerSecond ? ` (measured/estimate ${(m.tokensPerSecond / m.estimatedTokensPerSecond).toFixed(2)})` : '';
        const status = r.status === 'passed' ? '✅' : r.status === 'skipped' ? `⏭️ ${r.reason}` : `❌ ${r.reason ?? r.failures.join('; ')}`;
        lines.push(`| ${r.category} | ${r.modelId} | ${r.device} | ${r.tiers.join(', ')} | ${status} | ${key}${ratio} | ${m.coldLoadMs ?? '—'} / ${m.warmLoadMs ?? '—'} ms | ${m.peakMemoryMB ?? '—'} MB | ${(r.output ?? '').replace(/\|/g, '/').slice(0, 60)} |`);
    }
    const counts = ['passed', 'failed', 'error', 'skipped'].map(status => `${results.filter(r => r.status === status).length} ${status}`).join(' · ');
    lines.push('', counts, '');
    const markdown = lines.join('\n');
    writeFileSync(path.join(DIR, 'report.md'), markdown);
    writeFileSync(path.join(DIR, 'results.json'), JSON.stringify({ machine, results }, null, 2));
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
    console.log(`\nBenchmark report: ${path.join(DIR, 'report.md')} (${counts})`);
}
