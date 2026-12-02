import { describe, expect, it } from 'vitest';
import { parseModelReference } from '../../src/catalog/ModelReference.js';

describe('parseModelReference', () => {
    it.each([
        ['qwen2.5-1.5b-instruct', { kind: 'catalog', id: 'qwen2.5-1.5b-instruct' }],
        ['bartowski/Llama-3.2-3B-Instruct-GGUF', { kind: 'hf', repo: 'bartowski/Llama-3.2-3B-Instruct-GGUF' }],
        ['owner/repo@v2', { kind: 'hf', repo: 'owner/repo', revision: 'v2', file: undefined }],
        ['owner/repo:model-Q8_0.gguf', { kind: 'hf', repo: 'owner/repo', revision: undefined, file: 'model-Q8_0.gguf' }],
        ['hf:owner/repo', { kind: 'hf', repo: 'owner/repo', revision: undefined, file: undefined }],
        ['hf:owner/repo@abc123', { kind: 'hf', repo: 'owner/repo', revision: 'abc123', file: undefined }],
        ['hf:owner/repo@v1:sub/model-Q4_K_M.gguf', { kind: 'hf', repo: 'owner/repo', revision: 'v1', file: 'sub/model-Q4_K_M.gguf' }],
        ['hf:owner/repo:model.gguf', { kind: 'hf', repo: 'owner/repo', revision: undefined, file: 'model.gguf' }],
        ['hf.co/owner/repo', { kind: 'hf', repo: 'owner/repo', revision: undefined, file: undefined }],
        ['https://huggingface.co/owner/repo', { kind: 'hf', repo: 'owner/repo' }],
        ['https://huggingface.co/owner/repo/tree/dev', { kind: 'hf', repo: 'owner/repo', revision: 'dev' }],
        ['https://huggingface.co/owner/repo/blob/main/m%20q4.gguf', { kind: 'hf', repo: 'owner/repo', revision: 'main', file: 'm q4.gguf' }],
        ['https://huggingface.co/owner/repo/resolve/abc/dir/m.gguf?download=true', { kind: 'hf', repo: 'owner/repo', revision: 'abc', file: 'dir/m.gguf' }],
        ['https://cdn.example.com/m.gguf', { kind: 'url', url: 'https://cdn.example.com/m.gguf' }],
        ['https://huggingface.co/owner', { kind: 'url', url: 'https://huggingface.co/owner' }],
        ['./models/m.gguf', { kind: 'local', path: './models/m.gguf' }],
        ['/abs/m.gguf', { kind: 'local', path: '/abs/m.gguf' }],
        ['C:\\models\\m.gguf', { kind: 'local', path: 'C:\\models\\m.gguf' }],
        ['file:///tmp/m.gguf', { kind: 'local', path: '/tmp/m.gguf' }],
        ['model.gguf', { kind: 'local', path: 'model.gguf' }],
        ['Llama-3.2-1B-Instruct-q4f16_1-MLC', { kind: 'mlc', modelId: 'Llama-3.2-1B-Instruct-q4f16_1-MLC' }],
        ['Llama-3.1-8B-Instruct-q4f16_1-MLC-1k', { kind: 'mlc', modelId: 'Llama-3.1-8B-Instruct-q4f16_1-MLC-1k' }],
    ])('%s', (input, expected) => {
        expect(parseModelReference(input, ['qwen2.5-1.5b-instruct'])).toEqual(expected);
    });

    it('rejects empty and unrecognised references', () => {
        expect(() => parseModelReference('  ')).toThrow('empty');
        expect(() => parseModelReference('not a model')).toThrow(/Unrecognised model/);
        expect(() => parseModelReference('hf:nope')).toThrow(/Invalid Hugging Face reference/);
    });
});
