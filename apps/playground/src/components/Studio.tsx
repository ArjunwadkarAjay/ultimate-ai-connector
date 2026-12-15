import { useEffect, useRef, useState } from 'react';
import { ModelStorage, UltimateAIConnector } from '@ultimate-ai-connector/sdk';
import type { ModelTask, TaskResolvedConfig, TaskSupport } from '@ultimate-ai-connector/sdk';
import { AudioLines, Eye, FileVideo, Image as ImageIcon, Loader2, Mic, Search, Sparkles, Square, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { storageOptions } from '@/lib/storageSetting';

const TASK_LABELS: Record<string, string> = {
    'speech-to-text': 'Speech → text',
    'text-to-speech': 'Text → speech',
    embeddings: 'Embeddings / search',
    'image-to-text': 'Image captioning',
    'image-text-to-text': 'Ask about an image',
    'image-classification': 'Image classification',
    'object-detection': 'Object detection',
    'image-upscale': 'Image upscaling',
    'text-to-image': 'Image generation',
    'video-to-text': 'Video → text',
    'text-to-video': 'Video generation',
    'text-to-music': 'Music generation',
};

/**
 * One ultimate-ai-connector engine per panel (so each panel can use its own model), created on first use.
 * The same engine runs every task: `engine.transcribe()`, `engine.caption()`, `engine.generateImage()`, …
 */
function useTaskEngine<T extends ModelTask>(task: T) {
    const engineRef = useRef<{ engine: UltimateAIConnector; model?: string } | null>(null);
    const [customModel, setCustomModel] = useState('');
    const [loading, setLoading] = useState(false);
    const [progress, setProgress] = useState<string>('');
    const [config, setConfig] = useState<TaskResolvedConfig | null>(null);
    const [storageMessage, setStorageMessage] = useState('');
    const [error, setError] = useState<string>('');

    const run = async <R,>(work: (engine: UltimateAIConnector) => Promise<R>): Promise<R | undefined> => {
        setError('');
        setLoading(true);
        try {
            const wanted = customModel.trim() || undefined;
            let current = engineRef.current;
            if (!current || current.model !== wanted) {
                await current?.engine.dispose();
                const engine = new UltimateAIConnector({ logger: false, storage: storageOptions(), tasks: { [task]: { model: wanted } } });
                current = { engine, model: wanted };
                engineRef.current = current;
                const plan = await engine.prepare(task, { dryRun: true });
                setConfig(plan);
                setProgress(`${plan.model.name} · ~${plan.downloadMB} MB. Downloading and saving for reuse…`);
                const loaded = await engine.prepare(task, {
                    onProgress: p => setProgress(`${Math.round(p.progress * 100)}% ${p.text} · writing to model cache`),
                });
                setConfig(loaded);
                if (loaded.platform === 'browser' && loaded.storage) {
                    try {
                        const stored = await new ModelStorage().list();
                        const modelFile = stored.find(model => model.id === loaded.model.id || model.repo === loaded.model.repo);
                        const destination = loaded.storage.sharing === 'site-only' ? 'this site’s' : 'configured shared';
                        setStorageMessage(modelFile
                            ? `Verified: ${Math.round(modelFile.sizeBytes / 1_000_000)} MB saved for reuse in ${destination} browser storage${loaded.storage.persisted === false ? ' · may be evicted when storage is low' : ''}.`
                            : 'Model loaded, but its saved files could not be confirmed in this site’s list. Shared browser storage may not be enumerable. Check System → Model storage.');
                    } catch {
                        setStorageMessage('Model loaded; browser storage could not be inspected. Check System → Model storage.');
                    }
                }
            }
            return await work(current.engine);
        } catch (e: any) {
            setError(e?.message ?? String(e));
            return undefined;
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => () => void engineRef.current?.engine.dispose(), []);
    return { run, loading, progress, config, storageMessage, error, customModel, setCustomModel };
}

function Panel({ task, icon, children, state }: { task: ModelTask; icon: React.ReactNode; children: React.ReactNode; state: ReturnType<typeof useTaskEngine> }) {
    return (
        <section data-testid={`panel-${task}`} className="rounded-xl border border-border/60 bg-card/60 p-4 space-y-3">
            <header className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-sm flex items-center gap-2">{icon} {TASK_LABELS[task]}</h3>
                {state.loading && <span className="text-[11px] text-muted-foreground flex items-center gap-1"><Loader2 size={12} className="animate-spin" />{state.progress}</span>}
            </header>
            <Input
                value={state.customModel}
                onChange={e => state.setCustomModel(e.target.value)}
                placeholder="Model (optional): catalog id, Hugging Face repo, folder URL or local folder, e.g. onnx-community/whisper-large-v3-turbo"
                className="h-8 text-xs"
                data-testid={`model-${task}`}
            />
            {children}
            {state.error && <p data-testid={`error-${task}`} className="text-xs text-red-500 break-words">{state.error}</p>}
            {state.config && (
                <div data-testid={`config-${task}`} className="text-[11px] text-muted-foreground">
                    <p>
                        {state.config.model.name} · {state.config.device}{state.config.dtype && typeof state.config.dtype === 'string' ? ` · ${state.config.dtype}` : ''} · ~{state.config.downloadMB}MB · licence {state.config.model.license}
                        {state.config.warnings.length > 0 && <span className="block text-amber-600">{state.config.warnings.join(' ')}</span>}
                    </p>
                    {state.config.storage?.cacheDir
                        ? <p>Cached for reuse in {state.config.storage.cacheDir}.</p>
                        : state.config.storage && <p>Browser cache policy: {state.config.storage.sharing === 'site-only' ? 'this site only' : 'configured shared storage'}{state.config.storage.persisted === true ? ' · persistence granted' : state.config.storage.persisted === false ? ' · browser may evict it when storage is low' : ''}.</p>}
                    {state.storageMessage && <p>{state.storageMessage}</p>}
                </div>
            )}
        </section>
    );
}

function SpeechToTextPanel() {
    const state = useTaskEngine('speech-to-text');
    const [text, setText] = useState('');
    const [recording, setRecording] = useState<MediaRecorder | null>(null);

    const transcribe = (audio: Blob) => state.run(async engine => setText((await engine.transcribe(audio)).text || '(no speech detected)'));

    const toggleRecording = async () => {
        if (recording) return recording.stop();
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const recorder = new MediaRecorder(stream);
            const chunks: Blob[] = [];
            recorder.ondataavailable = e => chunks.push(e.data);
            recorder.onstop = () => {
                stream.getTracks().forEach(t => t.stop());
                setRecording(null);
                void transcribe(new Blob(chunks, { type: recorder.mimeType }));
            };
            recorder.start();
            setRecording(recorder);
        } catch (e: any) {
            setText(`Microphone unavailable: ${e?.message ?? e}`);
        }
    };

    return (
        <Panel task="speech-to-text" icon={<Mic size={16} />} state={state}>
            <div className="flex gap-2 flex-wrap">
                <Button size="sm" onClick={toggleRecording} disabled={state.loading}>{recording ? <><Square size={14} /> Stop</> : <><Mic size={14} /> Record</>}</Button>
                <Input type="file" accept="audio/*" className="h-8 text-xs max-w-xs" data-testid="stt-file" onChange={e => e.target.files?.[0] && transcribe(e.target.files[0])} />
            </div>
            {text && <p data-testid="stt-output" className="text-sm bg-muted/40 rounded p-2">{text}</p>}
        </Panel>
    );
}

function TextToSpeechPanel() {
    const state = useTaskEngine('text-to-speech');
    const [text, setText] = useState('Hello! This voice was generated on your device.');
    const [url, setUrl] = useState('');
    const speak = () => state.run(async engine => {
        const audio = await engine.speak(text);
        setUrl(URL.createObjectURL(audio.toBlob()));
    });
    return (
        <Panel task="text-to-speech" icon={<Volume2 size={16} />} state={state}>
            <Textarea value={text} onChange={e => setText(e.target.value)} className="text-sm min-h-[60px]" />
            <Button size="sm" onClick={speak} disabled={state.loading || !text.trim()}><AudioLines size={14} /> Speak</Button>
            {url && <audio data-testid="tts-output" controls src={url} className="w-full" autoPlay />}
        </Panel>
    );
}

function EmbeddingsPanel() {
    const state = useTaskEngine('embeddings');
    const [query, setQuery] = useState('How do I reset my password?');
    const [docs, setDocs] = useState('Passwords must be at least 12 characters long.\nClick "Forgot password" on the sign-in page to get a reset link.\nOur office is closed on public holidays.');
    const [results, setResults] = useState<Array<{ document: string; score: number }>>([]);
    const [embeddingInfo, setEmbeddingInfo] = useState('');
    const search = () => state.run(async engine => setResults(await engine.rank(query, docs.split('\n').map(d => d.trim()).filter(Boolean))));
    const embed = () => state.run(async engine => {
        const vectors = await engine.embed(query, { kind: 'query' });
        setEmbeddingInfo(`${vectors[0]?.length ?? 0} values · [${vectors[0]?.slice(0, 6).map(value => value.toFixed(3)).join(', ') ?? ''}, …]`);
    });
    return (
        <Panel task="embeddings" icon={<Search size={16} />} state={state}>
            <Input value={query} onChange={e => setQuery(e.target.value)} className="h-8 text-sm" />
            <Textarea value={docs} onChange={e => setDocs(e.target.value)} className="text-sm min-h-[70px]" placeholder="One document per line" />
            <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={search} disabled={state.loading}><Search size={14} /> Rank documents</Button>
                <Button size="sm" variant="outline" onClick={embed} disabled={state.loading}>Create embedding</Button>
            </div>
            {embeddingInfo && <p data-testid="embedding-output" className="text-xs text-muted-foreground break-all">Embedding: {embeddingInfo}</p>}
            {results.length > 0 && (
                <ol data-testid="embeddings-output" className="text-sm space-y-1">
                    {results.map(r => <li key={r.document}><span className="font-mono text-xs mr-2">{r.score.toFixed(3)}</span>{r.document}</li>)}
                </ol>
            )}
        </Panel>
    );
}

function ImagePanels() {
    const [image, setImage] = useState<File | null>(null);
    const [preview, setPreview] = useState('');
    const caption = useTaskEngine('image-to-text');
    const ask = useTaskEngine('image-text-to-text');
    const classify = useTaskEngine('image-classification');
    const detect = useTaskEngine('object-detection');
    const [question, setQuestion] = useState('What is in this picture?');
    const [out, setOut] = useState<Record<string, string>>({});
    const set = (key: string, value: string) => setOut(o => ({ ...o, [key]: value }));

    return (
        <div className="space-y-3">
            <div className="flex items-center gap-3">
                <Input type="file" accept="image/*" className="h-8 text-xs max-w-xs" data-testid="image-file"
                    onChange={e => {
                        const file = e.target.files?.[0] ?? null;
                        setImage(file);
                        setPreview(file ? URL.createObjectURL(file) : '');
                    }} />
                {preview && <img src={preview} alt="selected" className="h-16 rounded border" />}
            </div>
            <div className="grid md:grid-cols-2 gap-3">
                <Panel task="image-to-text" icon={<ImageIcon size={16} />} state={caption}>
                    <Button size="sm" disabled={!image || caption.loading} onClick={() => caption.run(async e => set('caption', await e.caption(image!)))}>Caption</Button>
                    {out.caption && <p data-testid="caption-output" className="text-sm">{out.caption}</p>}
                </Panel>
                <Panel task="image-text-to-text" icon={<Eye size={16} />} state={ask}>
                    <Input value={question} onChange={e => setQuestion(e.target.value)} className="h-8 text-sm" />
                    <Button size="sm" disabled={!image || ask.loading} onClick={() => ask.run(async e => set('ask', await e.ask(image!, question)))}>Ask</Button>
                    {out.ask && <p data-testid="ask-output" className="text-sm">{out.ask}</p>}
                </Panel>
                <Panel task="image-classification" icon={<ImageIcon size={16} />} state={classify}>
                    <Button size="sm" disabled={!image || classify.loading} onClick={() => classify.run(async e => set('classify', (await e.classify(image!, { topK: 3 })).map(c => `${c.label} (${(c.score * 100).toFixed(0)}%)`).join(', ')))}>Classify</Button>
                    {out.classify && <p data-testid="classify-output" className="text-sm">{out.classify}</p>}
                </Panel>
                <Panel task="object-detection" icon={<ImageIcon size={16} />} state={detect}>
                    <Button size="sm" disabled={!image || detect.loading} onClick={() => detect.run(async e => set('detect', (await e.detect(image!)).map(d => `${d.label} ${(d.score * 100).toFixed(0)}%`).join(', ') || 'nothing found'))}>Detect objects</Button>
                    {out.detect && <p data-testid="detect-output" className="text-sm">{out.detect}</p>}
                </Panel>
            </div>
        </div>
    );
}

function ImageGenerationPanel() {
    const state = useTaskEngine('text-to-image');
    const [prompt, setPrompt] = useState('A watercolor lighthouse at sunset');
    const [url, setUrl] = useState('');
    const generate = () => state.run(async engine => setUrl(URL.createObjectURL(await (await engine.generateImage(prompt)).toBlob())));
    return (
        <Panel task="text-to-image" icon={<Sparkles size={16} />} state={state}>
            <p className="text-[11px] text-muted-foreground">Experimental: Janus-Pro 1B on WebGPU (~1.5GB download). Without a capable GPU this explains why it is unavailable.</p>
            <Input value={prompt} onChange={e => setPrompt(e.target.value)} className="h-8 text-sm" />
            <Button size="sm" onClick={generate} disabled={state.loading || !prompt.trim()}><Sparkles size={14} /> Generate</Button>
            {url && <img data-testid="image-gen-output" src={url} alt={prompt} className="rounded border max-h-64" />}
        </Panel>
    );
}

function VideoPanel() {
    const state = useTaskEngine('video-to-text');
    const [text, setText] = useState('');
    return (
        <Panel task="video-to-text" icon={<FileVideo size={16} />} state={state}>
            <Input type="file" accept="video/*" className="h-8 text-xs max-w-xs" data-testid="video-file"
                onChange={e => e.target.files?.[0] && state.run(async engine => setText((await engine.describeVideo(e.target.files![0], { frames: 4 })).text))} />
            {text && <pre data-testid="video-output" className="text-xs whitespace-pre-wrap bg-muted/40 rounded p-2">{text}</pre>}
        </Panel>
    );
}

export function Studio() {
    const [support, setSupport] = useState<Record<string, TaskSupport> | null>(null);
    const [supportError, setSupportError] = useState('');

    useEffect(() => {
        new UltimateAIConnector({ logger: false }).getTaskSupport().then(setSupport).catch(e => setSupportError(String(e?.message ?? e)));
    }, []);

    return (
        <div className="space-y-6 pb-10">
            <div>
                <h2 className="text-xl font-bold">Studio: speech, vision, search and image generation</h2>
                <p className="text-sm text-muted-foreground">Models download when first used. The playground caches them in this site’s browser storage and shows the selected model, download progress, and storage status for each task.</p>
            </div>

            <section className="rounded-xl border border-border/60 p-4">
                <h3 className="font-semibold text-sm mb-2">What this device can do</h3>
                {supportError && <p className="text-xs text-red-500">{supportError}</p>}
                {!support && !supportError && <p className="text-xs text-muted-foreground">Checking device…</p>}
                {support && (
                    <table data-testid="support-table" className="w-full text-xs">
                        <tbody>
                            {Object.entries(support).map(([task, s]) => (
                                <tr key={task} data-testid={`support-${task}`} data-supported={s.supported} className="border-t border-border/40">
                                    <td className="py-1 pr-3 font-medium whitespace-nowrap">{TASK_LABELS[task] ?? task}</td>
                                    <td className="py-1 pr-3">{s.supported ? '✅' : '—'}</td>
                                    <td className="py-1 text-muted-foreground">{s.supported ? `${s.modelName} on ${s.device}, ~${s.downloadMB}MB` : s.reason}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </section>

            <div className="grid md:grid-cols-2 gap-3">
                <SpeechToTextPanel />
                <TextToSpeechPanel />
            </div>
            <EmbeddingsPanel />
            <ImagePanels />
            <div className="grid md:grid-cols-2 gap-3">
                <ImageGenerationPanel />
                <VideoPanel />
            </div>
        </div>
    );
}
