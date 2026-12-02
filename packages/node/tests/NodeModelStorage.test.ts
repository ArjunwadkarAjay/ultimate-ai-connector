import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { defaultTaskCacheDir, NodeModelStorage } from '../src/utils/NodeModelStorage.js';

function dirs() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ultimate-ai-connector-storage-'));
    const models = path.join(root, 'models');
    const tasks = path.join(root, 'tasks');
    fs.mkdirSync(models);
    fs.writeFileSync(path.join(models, 'qwen-abc.gguf'), Buffer.alloc(100));
    fs.writeFileSync(path.join(models, 'qwen-abc.gguf.sha256'), 'f'.repeat(64));
    fs.writeFileSync(path.join(models, 'other.gguf'), Buffer.alloc(10));
    fs.writeFileSync(path.join(models, 'notes.txt'), 'x');
    fs.mkdirSync(path.join(tasks, 'Xenova', 'whisper-base', 'onnx'), { recursive: true });
    fs.writeFileSync(path.join(tasks, 'Xenova', 'whisper-base', 'config.json'), Buffer.alloc(5));
    fs.writeFileSync(path.join(tasks, 'Xenova', 'whisper-base', 'onnx', 'encoder.onnx'), Buffer.alloc(50));
    fs.writeFileSync(path.join(tasks, 'stray-file'), 'x');
    return { models, tasks };
}

describe('NodeModelStorage', () => {
    it('lists GGUF and task models with sizes and recorded checksums', () => {
        const storage = new NodeModelStorage(dirs());
        expect(storage.list().map(m => [m.id, m.kind, m.sizeBytes, m.sha256])).toEqual([
            ['qwen-abc.gguf', 'gguf', 100, 'f'.repeat(64)],
            ['Xenova/whisper-base', 'task', 55, undefined],
            ['other.gguf', 'gguf', 10, undefined],
        ]);
        expect(storage.totalBytes()).toBe(165);
    });

    it('deletes one model (with its checksum file) or everything', () => {
        const d = dirs();
        const storage = new NodeModelStorage(d);
        expect(storage.delete('qwen-abc.gguf')).toBe(100);
        expect(fs.existsSync(path.join(d.models, 'qwen-abc.gguf.sha256'))).toBe(false);
        expect(storage.delete('missing')).toBe(0);
        expect(storage.clear()).toBe(65);
        expect(storage.list()).toEqual([]);
        expect(fs.existsSync(path.join(d.models, 'notes.txt'))).toBe(true);
    });

    it('uses the default cache folders and handles missing ones', () => {
        const storage = new NodeModelStorage({ models: '/nonexistent/a', tasks: '/nonexistent/b' });
        expect(storage.list()).toEqual([]);
        expect(new NodeModelStorage().tasksDir).toBe(defaultTaskCacheDir());
        expect(defaultTaskCacheDir()).toMatch(/ultimate-ai-connector[\\/]tasks$/);
        process.env.ULTIMATE_AI_CONNECTOR_TASKS_CACHE_DIR = '/srv/t';
        expect(defaultTaskCacheDir()).toBe('/srv/t');
        delete process.env.ULTIMATE_AI_CONNECTOR_TASKS_CACHE_DIR;
        expect(new NodeModelStorage().modelsDir).toMatch(/models$/);
    });
});
