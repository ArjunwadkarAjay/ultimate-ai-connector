import { spawn } from 'child_process';
import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';
import os from 'os';
import path from 'path';
import {
    AccountEngine,
    SignInCancelledError,
    type AccountStore,
    type SignInHost,
    type SignInOptions,
} from '@ultimate-ai-connector/core';

/** Where Node keeps sign-ins: ~/.config/ultimate-ai-connector/accounts.json (or $ULTIMATE_AI_CONNECTOR_ACCOUNTS_FILE). */
export function defaultAccountsFile(env: NodeJS.ProcessEnv = process.env): string {
    if (env.ULTIMATE_AI_CONNECTOR_ACCOUNTS_FILE) return env.ULTIMATE_AI_CONNECTOR_ACCOUNTS_FILE;
    const base = env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
    return path.join(base, 'ultimate-ai-connector', 'accounts.json');
}

/**
 * Sign-ins in one JSON file readable only by this user (0600), written atomically. Writes are
 * serialised so a token refresh and a sign-in never overwrite each other.
 */
export class FileAccountStore implements AccountStore {
    private queue: Promise<unknown> = Promise.resolve();

    constructor(readonly file: string = defaultAccountsFile()) {}

    private async readAll(): Promise<Record<string, unknown>> {
        try {
            const parsed = JSON.parse(await readFile(this.file, 'utf8'));
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
            throw new Error(`Could not read ${this.file}: ${(error as Error).message}`);
        }
    }

    private update(change: (all: Record<string, unknown>) => void): Promise<void> {
        const run = this.queue.then(async () => {
            const all = await this.readAll();
            change(all);
            await mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
            const temporary = `${this.file}.${process.pid}.tmp`;
            await writeFile(temporary, JSON.stringify(all, null, 2), { mode: 0o600 });
            await rename(temporary, this.file);
        });
        this.queue = run.catch(() => undefined);
        return run;
    }

    async get<T>(key: string): Promise<T | undefined> {
        await this.queue;
        return (await this.readAll())[key] as T | undefined;
    }

    set(key: string, value: unknown): Promise<void> {
        return this.update(all => {
            all[key] = value;
        });
    }

    remove(key: string): Promise<void> {
        return this.update(all => {
            delete all[key];
        });
    }
}

/** Open a URL in the user's browser (best effort; the URL is also printed). */
export function openSystemBrowser(url: string): void {
    const [command, args] = process.platform === 'darwin' ? ['open', [url]]
        : process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url.replace(/&/g, '^&')]]
            : ['xdg-open', [url]];
    try {
        const child = spawn(command, args as string[], { stdio: 'ignore', detached: true });
        child.on('error', () => undefined);
        child.unref();
    } catch {
        // No browser opener: the printed URL is enough.
    }
}

const DONE_PAGE = `<!doctype html><meta charset="utf-8"><title>Signed in</title><body style="font-family:system-ui;margin:3rem">
<h1>You can close this tab</h1><p>Return to the app; it has your answer.</p></body>`;

/**
 * Node sign-in: a one-shot server on the loopback interface receives the provider's callback, and
 * the system browser shows the provider's page.
 */
export class LoopbackSignInHost implements SignInHost {
    readonly platform = 'node' as const;

    constructor(private readonly open: (url: string) => void = openSystemBrowser, private readonly log: (message: string) => void = message => process.stderr.write(`${message}\n`)) {}

    async authorize(buildUrl: (redirectUri: string) => string | Promise<string>, options: SignInOptions = {}): Promise<URLSearchParams> {
        const callbackPath = options.callbackPath ?? '/callback';
        let resolveCallback!: (params: URLSearchParams) => void;
        const received = new Promise<URLSearchParams>(resolve => {
            resolveCallback = resolve;
        });
        const server = createServer((req, res) => {
            const url = new URL(req.url ?? '/', 'http://127.0.0.1');
            if (req.method !== 'GET' || url.pathname !== callbackPath) {
                res.writeHead(404).end();
                return;
            }
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(DONE_PAGE);
            resolveCallback(url.searchParams);
        });
        const port = await listen(server, options.port ?? 0);
        const redirectUri = `http://${options.callbackHost ?? '127.0.0.1'}:${port}${callbackPath}`;
        let timer: NodeJS.Timeout | undefined;
        try {
            const url = await buildUrl(redirectUri);
            if (options.onUrl) options.onUrl(url);
            else {
                this.log(`Opening your browser to sign in. If it does not open, visit:\n${url}`);
                this.open(url);
            }
            const timeout = new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new SignInCancelledError('the provider', 'Sign-in timed out.')), options.timeoutMs ?? 300_000);
            });
            return await Promise.race([received, timeout]);
        } finally {
            if (timer) clearTimeout(timer);
            server.closeAllConnections?.();
            server.close();
        }
    }
}

/** Listen on 127.0.0.1 at the preferred port, or any free port when it is taken. */
function listen(server: Server, port: number): Promise<number> {
    const attempt = (p: number) => new Promise<number>((resolve, reject) => {
        const onError = (error: NodeJS.ErrnoException) => {
            server.off('listening', onListening);
            reject(error);
        };
        const onListening = () => {
            server.off('error', onError);
            resolve((server.address() as AddressInfo).port);
        };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(p, '127.0.0.1');
    });
    return attempt(port).catch(error => {
        if (port !== 0 && (error as NodeJS.ErrnoException).code === 'EADDRINUSE') return attempt(0);
        throw error;
    });
}

/**
 * forceEngine 'account' in Node: the system browser shows the provider's sign-in, a loopback
 * server receives the answer, and sign-ins are kept in a 0600 file in the user's config folder.
 */
export class AccountNodeEngine extends AccountEngine {
    constructor(host: SignInHost = new LoopbackSignInHost(), store?: AccountStore) {
        super({ host, defaultStore: () => store ?? new FileAccountStore() });
    }
}
