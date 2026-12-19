import type { Engine, InitializeOptions } from '../engine.js';
import type { AISource } from './types.js';

type SourceOptions = InitializeOptions & { family?: string; fallback?: Array<Engine | 'device'> };

/**
 * The engine options that select `source`, layered over `base` (the engine's constructor options) so
 * settings such as `appName` or `onPermissionRequest` carry over. An explicit choice turns off the
 * fallback chain unless `fallback` is given.
 */
export function sourceToOptions(source: AISource, base: SourceOptions = {}): SourceOptions {
    switch (source.kind) {
        case 'device':
            return {
                forceEngine: undefined, model: source.model ?? base.model, family: source.family ?? base.family, fallback: [],
                contextWindow: source.contextWindow ?? base.contextWindow,
                kvCacheDtype: source.kvCacheDtype ?? base.kvCacheDtype,
                webllmKvCache: source.webllmKvCache ?? base.webllmKvCache,
            };
        case 'browser':
            return { forceEngine: 'native', fallback: [] };
        case 'key':
            return {
                forceEngine: 'http-api',
                fallback: [],
                apiConfig: {
                    ...(base.apiConfig?.provider === source.provider ? base.apiConfig : {}),
                    provider: source.provider,
                    ...(source.apiKey !== undefined ? { apiKey: source.apiKey } : {}),
                    ...(source.model !== undefined ? { modelName: source.model } : {}),
                    ...(source.baseUrl !== undefined ? { baseUrl: source.baseUrl } : {}),
                    ...(source.headers !== undefined ? { headers: source.headers } : {}),
                },
            };
        case 'account':
            return {
                forceEngine: 'account',
                fallback: [],
                account: { ...base.account, provider: source.provider, accountId: source.accountId, model: source.model ?? (base.account?.provider === source.provider ? base.account.model : undefined) },
            };
        case 'agent': {
            const agent = { ...base.agent };
            for (const key of ['name', 'command', 'args', 'pairingCode', 'bridgeUrl'] as const) {
                if (source[key] !== undefined) (agent as Record<string, unknown>)[key] = source[key];
            }
            if (source.name !== undefined && source.command === undefined) delete agent.command;
            return { forceEngine: 'acp', fallback: [], agent };
        }
    }
}

/** The source that engine options select (for engines set up with `forceEngine`). */
export function sourceFromOptions(options: SourceOptions, engine?: Engine): AISource {
    switch (engine ?? options.forceEngine) {
        case 'native':
            return { kind: 'browser' };
        case 'http-api':
            return options.apiConfig
                ? { kind: 'key', provider: options.apiConfig.provider, model: options.apiConfig.modelName, baseUrl: options.apiConfig.baseUrl }
                : { kind: 'key', provider: 'openai' };
        case 'account':
            return { kind: 'account', provider: options.account?.provider ?? '', accountId: options.account?.accountId, model: options.account?.model };
        case 'acp':
            return { kind: 'agent', name: options.agent?.name, command: options.agent?.command };
        default:
            return {
                kind: 'device',
                ...(options.model ? { model: options.model } : {}),
                ...(options.family ? { family: options.family } : {}),
                ...(options.contextWindow ? { contextWindow: options.contextWindow } : {}),
                ...(options.kvCacheDtype ? { kvCacheDtype: options.kvCacheDtype } : {}),
                ...(options.webllmKvCache ? { webllmKvCache: options.webllmKvCache } : {}),
            };
    }
}

/** A short label for a source, e.g. for a status line: "On this device", "OpenAI key", "OpenRouter account". */
export function describeSource(source: AISource): string {
    switch (source.kind) {
        case 'device':
            return source.model ? `On this device (${source.model})` : 'On this device';
        case 'browser':
            return 'Built-in browser AI';
        case 'key':
            return `${source.provider} key${source.model ? ` (${source.model})` : ''}`;
        case 'account':
            return `${source.provider} account`;
        case 'agent':
            return `${source.name ?? source.command ?? 'local'} agent`;
    }
}
