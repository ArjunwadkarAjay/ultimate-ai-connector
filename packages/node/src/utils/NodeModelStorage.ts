import fs from 'fs';
import os from 'os';
import path from 'path';
import { defaultModelCacheDir } from './ModelDownloader.js';

export interface NodeStoredModel {
    /** GGUF file name, or `owner/repo` for task models. */
    id: string;
    kind: 'gguf' | 'task';
    path: string;
    sizeBytes: number;
    /** sha256 recorded after a verified download (GGUF only). */
    sha256?: string;
}

export function defaultTaskCacheDir(): string {
    return process.env.ULTIMATE_AI_CONNECTOR_TASKS_CACHE_DIR || path.join(os.homedir(), '.cache', 'ultimate-ai-connector', 'tasks');
}

/** Lists and removes models cached on disk by NodeEngine: GGUF text models and ONNX task models. */
export class NodeModelStorage {
    constructor(private readonly dirs: { models?: string; tasks?: string } = {}) {}

    get modelsDir(): string {
        return this.dirs.models ?? defaultModelCacheDir();
    }

    get tasksDir(): string {
        return this.dirs.tasks ?? defaultTaskCacheDir();
    }

    list(): NodeStoredModel[] {
        const models: NodeStoredModel[] = [];
        if (fs.existsSync(this.modelsDir)) {
            for (const name of fs.readdirSync(this.modelsDir)) {
                if (!name.endsWith('.gguf')) continue;
                const file = path.join(this.modelsDir, name);
                const sidecar = `${file}.sha256`;
                models.push({
                    id: name,
                    kind: 'gguf',
                    path: file,
                    sizeBytes: fs.statSync(file).size,
                    sha256: fs.existsSync(sidecar) ? fs.readFileSync(sidecar, 'utf8').trim() : undefined,
                });
            }
        }
        if (fs.existsSync(this.tasksDir)) {
            for (const owner of fs.readdirSync(this.tasksDir)) {
                const ownerDir = path.join(this.tasksDir, owner);
                if (!fs.statSync(ownerDir).isDirectory()) continue;
                for (const repo of fs.readdirSync(ownerDir)) {
                    const dir = path.join(ownerDir, repo);
                    if (fs.statSync(dir).isDirectory()) models.push({ id: `${owner}/${repo}`, kind: 'task', path: dir, sizeBytes: dirSize(dir) });
                }
            }
        }
        return models.sort((a, b) => b.sizeBytes - a.sizeBytes);
    }

    totalBytes(): number {
        return this.list().reduce((n, m) => n + m.sizeBytes, 0);
    }

    /** Remove one model by id (file name or owner/repo). Returns bytes freed. */
    delete(id: string): number {
        const model = this.list().find(m => m.id === id);
        if (!model) return 0;
        fs.rmSync(model.path, { recursive: true, force: true });
        if (model.kind === 'gguf') fs.rmSync(`${model.path}.sha256`, { force: true });
        return model.sizeBytes;
    }

    clear(): number {
        return this.list().reduce((freed, model) => freed + this.delete(model.id), 0);
    }
}

function dirSize(dir: string): number {
    let total = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        total += entry.isDirectory() ? dirSize(full) : fs.statSync(full).size;
    }
    return total;
}
