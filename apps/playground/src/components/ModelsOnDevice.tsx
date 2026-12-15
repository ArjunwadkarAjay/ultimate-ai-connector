import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, HardDrive, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { ModelStorage, type StorageReport } from '@ultimate-ai-connector/sdk';
import { Button } from '@/components/ui/button';
import { Hint } from '@/prefs';
import { useT } from '@/prefsContext';
import { getPersistSetting, setPersistSetting, type PersistSetting } from '@/lib/storageSetting';

const size = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);

interface Props {
  /** The model chosen to use next time (empty = automatic). */
  selected: string;
  onSelect: (id: string) => void;
  /** Disable choosing while connected. */
  locked: boolean;
  /** Changes when a connection starts or ends, so the list is read again. */
  refreshKey: unknown;
}

/**
 * Models already downloaded on this device (so nothing is downloaded twice), whether the browser promises
 * to keep them, and the setting that controls that.
 */
export function ModelsOnDevice({ selected, onSelect, locked, refreshKey }: Props) {
  const t = useT();
  const [report, setReport] = useState<StorageReport | null>(null);
  const [setting, setSetting] = useState<PersistSetting>(getPersistSetting());
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => new ModelStorage().report().then(setReport, () => setReport(null)), []);
  useEffect(() => {
    let live = true;
    new ModelStorage().report().then(r => live && setReport(r), () => live && setReport(null));
    return () => { live = false; };
  }, [refreshKey]);

  const keepNow = async () => {
    setBusy(true);
    try {
      const result = await new ModelStorage().requestPersistence(true);
      setMessage(result.persisted ? t('keepGranted') : t('keepDenied'));
      await refresh();
    } finally { setBusy(false); }
  };

  const changeSetting = (value: PersistSetting) => { setSetting(value); setPersistSetting(value); };
  const models = report?.models ?? [];
  const kept = report?.persisted === true;

  return (
    <section className="space-y-2 rounded-lg border border-border/60 bg-background/40 p-3" data-testid="models-on-device">
      <div className="flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          <HardDrive size={13} aria-hidden /> {t('downloaded')} <Hint>{t('downloadedTip')}</Hint>
        </h4>
        <button type="button" onClick={() => void refresh()} title={t('refresh')} aria-label={t('refresh')} className="text-muted-foreground hover:text-foreground"><RefreshCw size={13} /></button>
      </div>

      {models.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">{t('downloadedNone')}</p>
      ) : (
        <ul className="space-y-1">
          {models.map(model => {
            const chosen = selected === model.id;
            return (
              <li key={model.id} className={`flex items-center gap-2 rounded-md border px-2 py-1.5 text-[11px] ${chosen ? 'border-primary bg-primary/10' : 'border-border/50'}`}>
                <span className="min-w-0 flex-1 truncate font-medium" title={model.id}>{model.id}</span>
                <span className="shrink-0 text-muted-foreground">{size(model.sizeBytes)}</span>
                <Button size="sm" variant={chosen ? 'default' : 'outline'} className="h-6 px-2 text-[10px]" disabled={locked}
                  onClick={() => onSelect(chosen ? '' : model.id)} title={chosen ? t('clearModel') : undefined}>
                  {chosen ? <><CheckCircle2 size={11} /> {t('usingModel')}</> : t('useModel')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <div className={`flex items-start gap-1.5 rounded-md px-2 py-1.5 text-[11px] leading-snug ${kept ? 'bg-primary/10 text-foreground' : 'bg-amber-500/10 text-foreground'}`} role="status">
        {kept ? <ShieldCheck size={14} className="mt-px shrink-0 text-primary" aria-hidden /> : <ShieldAlert size={14} className="mt-px shrink-0 text-amber-500" aria-hidden />}
        <span>{kept ? t('keepOn') : t('keepOff')}</span>
      </div>
      {!kept && (
        <Button size="sm" variant="outline" className="h-7 w-full text-xs" disabled={busy} onClick={() => void keepNow()} data-testid="keep-models">
          <ShieldCheck size={12} /> {t('keepNow')}
        </Button>
      )}
      {message && <p className="text-[11px] text-muted-foreground" data-testid="keep-message">{message}</p>}

      <label className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1">{t('keepSetting')} <Hint>{t('keepSettingTip')} {t('evictedHint')}</Hint></span>
        <select value={setting} onChange={e => changeSetting(e.target.value as PersistSetting)} disabled={locked}
          className="h-7 max-w-[55%] rounded-md border border-input bg-background px-1.5 text-[11px] text-foreground" data-testid="keep-setting">
          <option value="keep">{t('keepAlways')}</option>
          <option value="auto">{t('keepAuto')}</option>
          <option value="off">{t('keepNever')}</option>
        </select>
      </label>
    </section>
  );
}
