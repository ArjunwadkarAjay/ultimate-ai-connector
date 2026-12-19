import { describe, expect, it } from 'vitest';
import { parseCli } from '../../src/acp/cli.js';

describe('ultimate-ai-connector-acp options', () => {
    it('runs the device-routed model by default, with model choices', () => {
        expect(parseCli([])).toMatchObject({ title: 'ultimate-ai-connector', engine: { model: undefined, family: undefined, tierModels: undefined, logger: false } });
        const options = parseCli(['--family', 'qwen', '--tier-models', '0=smollm2-135m-instruct,4=qwen2.5-7b-instruct', '--task-model', 'speech-to-text=whisper-small', '--system-prompt', 'Be brief.', '--title=Team AI']);
        expect(options).toMatchObject({
            title: 'Team AI', systemPrompt: 'Be brief.',
            engine: { family: 'qwen', tierModels: { 0: 'smollm2-135m-instruct', 4: 'qwen2.5-7b-instruct' }, tasks: { 'speech-to-text': { model: 'whisper-small' } } },
        });
        const env: Record<string, string | undefined> = {};
        parseCli(['--model', 'smollm2-360m-instruct', '--cache-dir', '/models'], env);
        expect(env).toEqual({ ULTIMATE_AI_CONNECTOR_TASKS_CACHE_DIR: '/models', ULTIMATE_AI_CONNECTOR_CACHE_DIR: '/models' });
    });

    it('uses the user\'s API key from the environment with --byok', () => {
        expect(parseCli(['--byok', 'anthropic', '--model', 'claude-x'], { ANTHROPIC_API_KEY: 'sk-ant' })).toEqual({
            title: 'ultimate-ai-connector (anthropic)', systemPrompt: undefined,
            engine: { forceEngine: 'http-api', apiConfig: { provider: 'anthropic', apiKey: 'sk-ant', baseUrl: undefined, modelName: 'claude-x' }, logger: false },
        });
        expect(parseCli(['--byok', 'openai-compatible', '--base-url', 'http://localhost:11434/v1', '--model', 'llama3.2'], {}).engine.apiConfig)
            .toEqual({ provider: 'openai-compatible', apiKey: undefined, baseUrl: 'http://localhost:11434/v1', modelName: 'llama3.2' });
        expect(parseCli(['--byok', 'openai', '--model', 'gpt-x'], { OPENAI_API_KEY: 'sk', OPENAI_BASE_URL: 'https://gw/v1' }).engine.apiConfig).toMatchObject({ apiKey: 'sk', baseUrl: 'https://gw/v1' });
        expect(parseCli(['--byok', '--model', 'claude-x'], {}).engine.apiConfig!.provider).toBe('anthropic');
    });

    it('rejects mistakes with a helpful message', () => {
        expect(() => parseCli(['stray'])).toThrow('Unexpected argument "stray"');
        expect(() => parseCli(['--modle', 'x'])).toThrow(/Unknown option --modle\. Options: --model/);
        expect(() => parseCli(['--task-model', 'whisper'])).toThrow('--task-model: "whisper" must look like <task>=<model>');
        expect(() => parseCli(['--byok', 'cohere', '--model', 'x'])).toThrow(/--byok cohere: use anthropic/);
        expect(() => parseCli(['--byok', 'openai'])).toThrow("--byok needs --model");
        expect(() => parseCli(['--tier-models', '9=x'])).toThrow('--tier-models: "9=x" must look like <tier 0-4>=<model>');
    });

    it('takes --effort and --speed for cloud sources only', () => {
        expect(parseCli(['--byok', 'openai', '--model', 'm', '--effort', 'xhigh', '--speed', 'fast'], { OPENAI_API_KEY: 'k' })).toMatchObject({ effort: 'xhigh', speed: 'fast' });
        expect(parseCli(['--account', 'openrouter', '--effort', 'auto'])).toMatchObject({ effort: 'auto' });
        expect(() => parseCli(['--byok', 'openai', '--model', 'm', '--effort', 'huge'], {})).toThrow('--effort: use auto');
        expect(() => parseCli(['--byok', 'openai', '--model', 'm', '--speed', 'ludicrous'], {})).toThrow('--speed: use standard or fast');
        expect(() => parseCli(['--effort', 'high'])).toThrow('for cloud sources');
    });
});
