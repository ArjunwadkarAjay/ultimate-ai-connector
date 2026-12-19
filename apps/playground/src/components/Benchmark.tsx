import { useEffect, useState } from 'react';
import { Gauge, Loader2, Play, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BenchResult, BenchCase, budgetFor, detectMachine, listCases, MachineInfo, runCase } from '../bench';
import { browserDeps } from '../bench/browserDeps';

type Row = BenchCase & { skipReason?: string };

const METRIC_LABELS: Record<string, string> = {
    tokensPerSecond: 'tok/s',
    estimatedTokensPerSecond: 'estimate tok/s',
    timeToFirstTokenMs: 'TTFT ms',
    realtimeFactor: '× real time',
    textsPerSecond: 'texts/s',
    msPerItem: 'ms/item',
    coldLoadMs: 'cold load ms',
    warmLoadMs: 'cached load ms',
    peakMemoryMB: 'memory MB',
};

function formatBudget(row: Row): string {
    return Object.entries(budgetFor(row))
        .map(([key, limit]) => `${METRIC_LABELS[key] ?? key} ${limit?.min !== undefined ? `≥ ${limit.min}` : ''}${limit?.max !== undefined ? `≤ ${limit.max}` : ''}`)
        .join(', ') || '—';
}

export function Benchmark() {
    const [machine, setMachine] = useState<MachineInfo | null>(null);
    const [rows, setRows] = useState<Row[]>([]);
    const [results, setResults] = useState<Record<string, BenchResult>>({});
    const [running, setRunning] = useState<string | null>(null);
    const [progress, setProgress] = useState('');
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        detectMachine(browserDeps).then(m => {
            setMachine(m);
            setRows(listCases(m));
        });
    }, []);

    const run = async (ids: string[]) => {
        if (!machine) return;
        for (const id of ids) {
            const row = rows.find(r => r.id === id)!;
            setRunning(id);
            const result = await runCase(row, machine, browserDeps, { onProgress: setProgress });
            setResults(prev => ({ ...prev, [id]: result }));
        }
        setRunning(null);
        setProgress('');
    };

    const copy = async () => {
        await navigator.clipboard.writeText(JSON.stringify({ machine, results: Object.values(results) }, null, 2));
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
    };

    const runnable = rows.filter(r => !r.skipReason).map(r => r.id);

    return (
        <div className="space-y-4 pb-10" data-testid="benchmark">
            <div>
                <h2 className="text-xl font-bold flex items-center gap-2"><Gauge size={20} /> Benchmarks</h2>
                <p className="text-sm text-muted-foreground">
                    Measures each tier's model for every category on this device: load time (first download and cached), speed, memory and a correctness check, against per-tier budgets.
                    Every model downloads on first run.
                </p>
            </div>

            {machine && (
                <p data-testid="bench-machine" className="text-xs text-muted-foreground">
                    This device: tier {machine.tier} · {machine.hasWebGPU ? 'hardware WebGPU' : 'no hardware WebGPU'} · {String(machine.summary.browser ?? '')} · {String(machine.summary.gpu ?? 'GPU unknown')} · {String(machine.summary.memoryGB)}GB · {String(machine.summary.cores)} cores
                </p>
            )}

            <div className="flex gap-2 items-center">
                <Button size="sm" data-testid="bench-run-all" disabled={!!running || runnable.length === 0} onClick={() => run(runnable)}>
                    {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Run all ({runnable.length})
                </Button>
                <Button size="sm" variant="outline" disabled={Object.keys(results).length === 0} onClick={copy}><Copy size={14} /> {copied ? 'Copied' : 'Copy results JSON'}</Button>
                {progress && <span className="text-xs text-muted-foreground">{progress}</span>}
            </div>

            <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[34rem] text-xs" data-testid="bench-table">
                <thead>
                    <tr className="text-left text-muted-foreground">
                        <th className="py-1 pr-2">Category</th><th className="pr-2">Model</th><th className="pr-2">Device</th><th className="pr-2">Tiers</th>
                        <th className="pr-2">Budget</th><th className="pr-2">Result</th><th />
                    </tr>
                </thead>
                <tbody>
                    {rows.map(row => {
                        const result = results[row.id];
                        return (
                            <tr key={row.id} data-testid={`bench-row-${row.id}`} data-status={result?.status ?? (row.skipReason ? 'skipped' : 'pending')} className="border-t border-border/40 align-top">
                                <td className="py-1 pr-2 font-medium">{row.category}</td>
                                <td className="pr-2">{row.modelId}</td>
                                <td className="pr-2">{row.device}</td>
                                <td className="pr-2">{row.tiers.join(', ')}</td>
                                <td className="pr-2 text-muted-foreground">{formatBudget(row)}</td>
                                <td className="pr-2">
                                    {row.skipReason && <span className="text-muted-foreground">skipped: {row.skipReason}</span>}
                                    {result && (
                                        <span className={result.status === 'passed' ? 'text-green-600' : result.status === 'skipped' ? 'text-muted-foreground' : 'text-red-500'}>
                                            {result.status}
                                            {result.reason && `: ${result.reason}`}
                                            {Object.entries(result.metrics).filter(([, v]) => v !== undefined).map(([k, v]) => ` · ${v} ${METRIC_LABELS[k] ?? k}`).join('')}
                                            {result.failures.length > 0 && ` · ${result.failures.join('; ')}`}
                                        </span>
                                    )}
                                </td>
                                <td>
                                    {!row.skipReason && (
                                        <Button size="sm" variant="ghost" className="h-6 px-2" disabled={!!running} onClick={() => run([row.id])}>
                                            {running === row.id ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                                        </Button>
                                    )}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
            </div>
        </div>
    );
}
