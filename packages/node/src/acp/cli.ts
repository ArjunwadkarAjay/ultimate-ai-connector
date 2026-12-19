/**
 * ultimate-ai-connector-acp: ultimate-ai-connector as an Agent Client Protocol (ACP) agent over stdio.
 *
 *   ultimate-ai-connector-acp                                   on-device model sized for this computer
 *   ultimate-ai-connector-acp --family qwen                     one family's lineup
 *   ultimate-ai-connector-acp --model smollm2-360m-instruct     a specific model (catalog id, HF repo, URL, file)
 *   ultimate-ai-connector-acp --tier-models 0=smollm2-135m-instruct,4=qwen2.5-7b-instruct
 *   ultimate-ai-connector-acp --byok anthropic --model <model>  the user's API key (ANTHROPIC_API_KEY)
 *   ultimate-ai-connector-acp --byok openai --model <model>     (OPENAI_API_KEY; OPENAI_BASE_URL for compatible servers)
 *   ultimate-ai-connector-acp --byok openai-compatible --base-url http://localhost:11434/v1 --model llama3.2
 *   ultimate-ai-connector-acp --account chatgpt [--model <id>]  the user's own account (sign in through ACP authenticate)
 *   ultimate-ai-connector-acp --byok openai --model <model> --effort high --speed fast   cloud defaults the client can change
 *
 * stdout carries the protocol; everything else is logged to stderr.
 */
import { Readable, Writable } from 'stream';
import type { ApiProvider, ReasoningEffort } from '@ultimate-ai-connector/core';
import { getAccountProvider, KNOWN_ACCOUNTS, loadAcpSdk, REASONING_EFFORTS, SignInRequiredError } from '@ultimate-ai-connector/core';
import { NodeEngine, NodeEngineOptions } from '../NodeEngine.js';
import { connectorConfigOptions, createConnectorAgent, type AgentAccount, type AgentEngine } from './ConnectorAcpAgent.js';
import { parseTierModels } from '../utils/tierModels.js';

export interface CliOptions {
    engine: NodeEngineOptions;
    /** `--account <p> --login|--logout`: sign in or out in the terminal, then exit. */
    accountAction?: 'login' | 'logout';
    systemPrompt?: string;
    title: string;
    /** Cloud sources: the starting reasoning effort and speed (clients can change them per session). */
    effort?: string;
    speed?: string;
}

const KEY_ENV: Record<string, string[]> = {
    anthropic: ['ANTHROPIC_API_KEY'],
    'anthropic-compatible': ['ANTHROPIC_API_KEY', 'ULTIMATE_AI_CONNECTOR_API_KEY'],
    openai: ['OPENAI_API_KEY'],
    'openai-compatible': ['OPENAI_API_KEY', 'ULTIMATE_AI_CONNECTOR_API_KEY'],
    gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    grok: ['XAI_API_KEY'],
};

export function parseCli(argv: string[], env: Record<string, string | undefined> = process.env): CliOptions {
    const flags = new Map<string, string>();
    const taskModels: Record<string, { model: string }> = {};
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (!arg.startsWith('--')) throw new Error(`Unexpected argument "${arg}"`);
        const [name, inline] = arg.slice(2).split('=', 2);
        const value = inline ?? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true');
        if (name === 'task-model') {
            const at = value.indexOf('=');
            if (at < 1) throw new Error(`--task-model: "${value}" must look like <task>=<model>`);
            taskModels[value.slice(0, at)] = { model: value.slice(at + 1) };
        } else flags.set(name, value);
    }
    const known = ['model', 'family', 'tier-models', 'task-model', 'byok', 'account', 'login', 'logout', 'base-url', 'system-prompt', 'cache-dir', 'title', 'effort', 'speed'];
    for (const name of flags.keys()) if (!known.includes(name)) throw new Error(`Unknown option --${name}. Options: ${known.map(k => `--${k}`).join(', ')}`);
    const effort = flags.get('effort');
    if (effort !== undefined && effort !== 'auto' && !REASONING_EFFORTS.includes(effort as ReasoningEffort)) throw new Error(`--effort: use auto, ${REASONING_EFFORTS.join(', ')}`);
    const speed = flags.get('speed');
    if (speed !== undefined && speed !== 'standard' && speed !== 'fast') throw new Error('--speed: use standard or fast');
    if ((effort !== undefined || speed !== undefined) && !flags.has('byok') && !flags.has('account')) throw new Error('--effort and --speed are for cloud sources (--byok or --account)');
    const cloud = { ...(effort !== undefined ? { effort } : {}), ...(speed !== undefined ? { speed } : {}) };

    const accountName = flags.get('account');
    if (accountName) {
        const provider = getAccountProvider(accountName);
        if (!provider || accountName === 'true') throw new Error(`--account: use ${KNOWN_ACCOUNTS.filter(p => p.runsIn !== 'browser').map(p => p.name).join(', ')}`);
        if (provider.runsIn === 'browser') throw new Error(`--account ${accountName}: ${provider.displayName} sign-in runs only in a web page`);
        return {
            accountAction: flags.has('login') ? 'login' : flags.has('logout') ? 'logout' : undefined,
            title: flags.get('title') ?? `Your ${provider.displayName} account`,
            systemPrompt: flags.get('system-prompt'),
            ...cloud,
            engine: { forceEngine: 'account', account: { provider: provider.name, model: flags.get('model') ?? env.ULTIMATE_AI_CONNECTOR_ACCOUNT_MODEL, appName: 'ultimate-ai-connector' }, logger: false },
        };
    }

    const byok = flags.get('byok');
    if (byok) {
        const provider = (byok === 'true' ? 'anthropic' : byok) as ApiProvider;
        if (!KEY_ENV[provider]) throw new Error(`--byok ${byok}: use ${Object.keys(KEY_ENV).join(', ')}`);
        const apiKey = KEY_ENV[provider].map(name => env[name]).find(Boolean);
        const baseUrl = flags.get('base-url') ?? (provider.startsWith('openai') ? env.OPENAI_BASE_URL : env.ANTHROPIC_BASE_URL);
        const modelName = flags.get('model');
        if (!modelName) throw new Error('--byok needs --model <the provider\'s model id>');
        return {
            title: flags.get('title') ?? `ultimate-ai-connector (${provider})`,
            systemPrompt: flags.get('system-prompt'),
            ...cloud,
            engine: { forceEngine: 'http-api', apiConfig: { provider, apiKey, baseUrl, modelName }, logger: false },
        };
    }
    if (flags.has('login') || flags.has('logout')) throw new Error('--login and --logout need --account <provider>');
    if (env.ULTIMATE_AI_CONNECTOR_TASKS_CACHE_DIR === undefined && flags.get('cache-dir')) env.ULTIMATE_AI_CONNECTOR_TASKS_CACHE_DIR = flags.get('cache-dir');
    if (flags.get('cache-dir')) env.ULTIMATE_AI_CONNECTOR_CACHE_DIR = flags.get('cache-dir');
    return {
        title: flags.get('title') ?? 'ultimate-ai-connector',
        systemPrompt: flags.get('system-prompt'),
        engine: {
            model: flags.get('model'),
            family: flags.get('family'),
            tierModels: parseTierModels(flags.get('tier-models'), '--tier-models'),
            tasks: taskModels as NodeEngineOptions['tasks'],
            logger: false,
        },
    };
}

type ConnectorAgent = Awaited<ReturnType<typeof createConnectorAgent>>;

/** What runAgentCli talks to; the defaults are the real process (tests pass their own). */
export interface CliRuntime {
    createEngine?: (options: NodeEngineOptions) => NodeEngine;
    /** Serve the agent until the client disconnects. Default: ACP over stdin/stdout. */
    serve?: (agent: ConnectorAgent) => Promise<void>;
    log?: (message: string) => void;
    env?: Record<string, string | undefined>;
    exit?: (code: number) => never;
}

async function serveOnStdio(agent: ConnectorAgent): Promise<void> {
    const acp = await loadAcpSdk();
    const stream = acp.ndJsonStream(Writable.toWeb(process.stdout) as WritableStream<Uint8Array>, Readable.toWeb(process.stdin) as unknown as ReadableStream<Uint8Array>);
    await agent.connect(stream).closed;
}

/** Run `ultimate-ai-connector-acp`: parse flags, start the engine, serve ACP on stdio until the client disconnects. */
export async function runAgentCli(argv: string[] = process.argv.slice(2), runtime: CliRuntime = {}): Promise<void> {
    const log = runtime.log ?? ((message: string) => process.stderr.write(`[ultimate-ai-connector-acp] ${message}\n`));
    const createEngine = runtime.createEngine ?? ((engineOptions: NodeEngineOptions) => new NodeEngine(engineOptions));
    let options: CliOptions;
    try {
        options = parseCli(argv, runtime.env);
    } catch (error) {
        log((error as Error).message);
        return (runtime.exit ?? process.exit)(2);
    }
    const progress: { listener?: (info: { progress: number; text: string }) => void } = {};
    let activeEngine = createEngine({ ...options.engine, onProgress: info => progress.listener?.(info) });
    if (options.accountAction) {
        await runAccountAction(activeEngine, options.accountAction, options.engine.account!.provider);
        return;
    }
    const account = options.engine.forceEngine === 'account' ? await accountHooks(activeEngine, options.engine.account!.provider, log) : undefined;
    const localSettings = !options.engine.forceEngine || options.engine.forceEngine === 'node-native';
    const cloud = options.engine.forceEngine === 'http-api' || options.engine.forceEngine === 'account';
    const cloudModel = options.engine.apiConfig?.modelName ?? options.engine.account?.model;
    // The provider's model list, for the client's model picker (best effort: a key may not list models).
    const models = cloud ? await listModelsQuietly(activeEngine, log) : [];
    const configOptions = connectorConfigOptions(
        { model: cloud ? cloudModel : options.engine.model, responseLength: 'balanced', creativity: 'balanced', effort: options.effort, speed: options.speed, tasks: Object.fromEntries(Object.entries(options.engine.tasks ?? {}).map(([task, choice]) => [task, String(choice.model ?? 'auto')])) },
        { model: localSettings, tasks: localSettings, cloud, models },
    );
    // A turn keeps the engine it started on; a replaced engine is disposed once its running turns end.
    const inFlight = new Map<NodeEngine, number>();
    const retired = new Set<NodeEngine>();
    const disposeWhenIdle = async (engine: NodeEngine) => {
        if (inFlight.get(engine)) retired.add(engine);
        else await engine.dispose().catch(error => log(`dispose failed: ${(error as Error)?.message ?? error}`));
    };
    const release = async (engine: NodeEngine) => {
        const left = (inFlight.get(engine) ?? 1) - 1;
        if (left > 0) return void inFlight.set(engine, left);
        inFlight.delete(engine);
        if (retired.delete(engine)) await disposeWhenIdle(engine);
    };
    const agentEngine: AgentEngine = {
        async *generateStream(text, config) {
            const engine = activeEngine;
            inFlight.set(engine, (inFlight.get(engine) ?? 0) + 1);
            try {
                yield* engine.generateStream(text, config);
            } finally {
                await release(engine);
            }
        },
        transcribe: audio => activeEngine.transcribe(audio),
        caption: image => activeEngine.caption(image),
        getContextWindow: () => activeEngine.getContextWindow?.(),
    };
    let chosenModel = options.engine.model;
    const chosenTasks = { ...(options.engine.tasks ?? {}) };
    const onConfigOption = async (id: string, value: string | boolean) => {
        if (typeof value !== 'string') return;
        if (cloud && id === 'model') {
            // Same key or account, another of its models: the engine switches source in place.
            const source = options.engine.forceEngine === 'account'
                ? { kind: 'account' as const, provider: options.engine.account!.provider, model: value }
                : { kind: 'key' as const, provider: options.engine.apiConfig!.provider, model: value };
            await activeEngine.use(source, { load: false });
            return;
        }
        if (!localSettings) return;
        if (id === 'model') chosenModel = value === 'auto' ? undefined : value;
        else if (id.startsWith('task:')) {
            const task = id.slice('task:'.length) as keyof NonNullable<NodeEngineOptions['tasks']>;
            if (value === 'auto') delete chosenTasks[task];
            else chosenTasks[task] = { ...chosenTasks[task], model: value };
        } else return;
        const previous = activeEngine;
        activeEngine = createEngine({ ...options.engine, model: chosenModel, family: chosenModel ? undefined : options.engine.family, tierModels: chosenModel ? undefined : options.engine.tierModels, tasks: chosenTasks, onProgress: info => progress.listener?.(info) });
        await disposeWhenIdle(previous);
    };
    const agent = await createConnectorAgent(agentEngine, { title: options.title, systemPrompt: options.systemPrompt, progress, log, account, configOptions, onConfigOption });
    log(`ready (${options.engine.forceEngine ? options.title : 'on-device'})`);
    await (runtime.serve ?? serveOnStdio)(agent);
    await activeEngine.dispose();
}


/** The cloud source's models, or none when the provider has no list or it cannot be read now. */
async function listModelsQuietly(engine: NodeEngine, log: (message: string) => void): Promise<Array<{ id: string; name: string }>> {
    if (typeof engine.listModels !== 'function') return [];
    try {
        return await Promise.race([
            engine.listModels(),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timed out')), 8000).unref?.()),
        ]);
    } catch (error) {
        log(`model list not available: ${(error as Error)?.message ?? error}`);
        return [];
    }
}

/** The engine calls `--account` mode needs (a NodeEngine). */
export type AccountCliEngine = Pick<NodeEngine, 'initialize' | 'isSignedIn' | 'getAccount' | 'signIn' | 'signOut' | 'dispose'>;

/** `--account` mode: restore a saved sign-in now, and sign in or out when the client asks. */
export async function accountHooks(engine: AccountCliEngine, providerName: string, log: (message: string) => void): Promise<AgentAccount> {
    const provider = getAccountProvider(providerName)!;
    try {
        await engine.initialize();
    } catch (error) {
        if (!(error instanceof SignInRequiredError)) log(`saved sign-in not usable: ${(error as Error)?.message ?? error}`);
    }
    const status = () => ({ signedIn: engine.isSignedIn(), account: engine.getAccount() });
    return {
        method: { id: provider.name, name: `Sign in with ${provider.displayName}`, description: provider.setup.user },
        status,
        async signIn() {
            await engine.signIn();
            return status();
        },
        signOut: () => engine.signOut(),
    };
}

/** Sign in or out in the terminal (`--login` / `--logout`). */
export async function runAccountAction(engine: AccountCliEngine, action: 'login' | 'logout', providerName: string, say: (message: string) => void = message => process.stderr.write(`${message}\n`)): Promise<void> {
    const provider = getAccountProvider(providerName)!;
    if (action === 'logout') {
        try {
            await engine.initialize();
        } catch {
            // Not signed in: signing out still clears anything saved.
        }
        await engine.signOut();
        say(`Signed out of ${provider.displayName}.`);
        return;
    }
    const account = await engine.signIn();
    say(`Signed in to ${provider.displayName}${account?.email ? ` as ${account.email}` : account?.name ? ` as ${account.name}` : ''}.`);
    await engine.dispose();
}
