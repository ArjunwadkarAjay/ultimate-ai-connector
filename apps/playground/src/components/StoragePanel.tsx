import { useEffect, useState } from 'react';
import { HardDrive, Trash2, Lock, Share2, ShieldCheck } from 'lucide-react';
import { ModelStorage, StorageReport } from '@ultimate-ai-connector/core';
import { Button } from '@/components/ui/button';
import { getSharingSetting, setSharingSetting, SharingSetting } from '@/lib/storageSetting';

const mb = (bytes?: number) => (bytes === undefined ? '—' : bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : `${Math.round(bytes / 1e6)} MB`);

export function StoragePanel() {
    const [report, setReport] = useState<StorageReport | null>(null);
    const [sharing, setSharing] = useState<SharingSetting>(getSharingSetting());
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const storage = new ModelStorage();

    const refresh = async () => setReport(await storage.report());
    useEffect(() => void refresh(), []);

    const act = async (work: () => Promise<string>) => {
        setBusy(true);
        try {
            setMessage(await work());
            await refresh();
        } catch (e: any) {
            setMessage(e?.message ?? String(e));
        } finally {
            setBusy(false);
        }
    };

    const changeSharing = (value: SharingSetting) => {
        setSharing(value);
        setSharingSetting(value);
        setMessage(value === 'shared'
            ? 'Models loaded from now on may be shared through Cross-Origin Storage (where supported), so other sites can reuse them.'
            : 'Models loaded from now on stay private to this site.');
    };

    return (
        <section data-testid="storage-panel" className="rounded-xl border border-border/60 p-4 space-y-3 mt-6">
            <h3 className="font-semibold text-sm flex items-center gap-2"><HardDrive size={16} /> Model storage</h3>
            {report && (
                <p data-testid="storage-summary" className="text-xs text-muted-foreground">
                    {report.models.length} models · {mb(report.modelsBytes)} on this site · origin uses {mb(report.usageBytes)} of {mb(report.quotaBytes)} ·{' '}
                    {report.persisted ? 'persistent (not evicted)' : 'not persistent (may be evicted when space is low)'} ·{' '}
                    Cross-Origin Storage {report.crossOriginStorageAvailable ? 'available' : 'not available in this browser'}
                </p>
            )}

            <div className="flex flex-wrap gap-2 items-center text-xs">
                <span className="text-muted-foreground">Sharing:</span>
                <Button size="sm" variant={sharing === 'site-only' ? 'default' : 'outline'} data-testid="sharing-site-only" onClick={() => changeSharing('site-only')}><Lock size={12} /> This site only</Button>
                <Button size="sm" variant={sharing === 'shared' ? 'default' : 'outline'} data-testid="sharing-shared" onClick={() => changeSharing('shared')}><Share2 size={12} /> Share across sites</Button>
                <Button size="sm" variant="outline" disabled={busy || report?.persisted} data-testid="storage-persist"
                    onClick={() => act(async () => {
                        const r = await storage.requestPersistence(true);
                        return r.persisted ? 'Storage is now persistent.' : `Not granted: ${r.reason}`;
                    })}><ShieldCheck size={12} /> Keep models</Button>
                <Button size="sm" variant="outline" disabled={busy || !report?.models.length} data-testid="storage-clear"
                    onClick={() => act(async () => `Freed ${mb(await storage.clear())}.`)}><Trash2 size={12} /> Clear all</Button>
            </div>

            {report && report.models.length > 0 && (
                <table className="w-full text-xs" data-testid="storage-table">
                    <tbody>
                        {report.models.map(model => (
                            <tr key={model.id} className="border-t border-border/40">
                                <td className="py-1 pr-2 font-medium break-all">{model.id}</td>
                                <td className="pr-2">{mb(model.sizeBytes)}</td>
                                <td className="pr-2 text-muted-foreground">{model.stores.join(', ')}</td>
                                <td><Button size="sm" variant="ghost" className="h-6 px-2" disabled={busy} onClick={() => act(async () => `Freed ${mb(await storage.delete(model.id))}.`)}><Trash2 size={12} /></Button></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            {message && <p data-testid="storage-message" className="text-xs">{message}</p>}
            <p className="text-[11px] text-muted-foreground">
                Shared models are kept by the browser and can be reused by other sites; this page cannot list or delete them. WebGPU (WebLLM) models always stay private to this site.
            </p>
        </section>
    );
}
