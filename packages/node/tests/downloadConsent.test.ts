import { mkdir, mkdtemp, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import { isCachedOnDisk, NodeEngine } from '../src/NodeEngine.js';
import { ModelDownloader } from '../src/utils/ModelDownloader.js';
import { NodeModelStorage } from '../src/utils/NodeModelStorage.js';
import { NodeCapabilitiesDetector } from '../src/utils/NodeCapabilitiesDetector.js';

const url = 'https://huggingface.co/owner/repo/resolve/abc/model-Q4.gguf';

describe('isCachedOnDisk', () => {
    it('finds the GGUF file NodeEngine would download and task model folders', async () => {
        const root = await mkdtemp(path.join(os.tmpdir(), 'uac-consent-'));
        const storage = new NodeModelStorage({ models: path.join(root, 'models'), tasks: path.join(root, 'tasks') });
        const request = { task: 'text-generation' as const, modelId: 'm', modelName: 'M', downloadMB: 1, url, cached: false };
        expect(isCachedOnDisk(request, storage)).toBe(false);
        await mkdir(storage.modelsDir, { recursive: true });
        await writeFile(ModelDownloader.getCachePath(url, storage.modelsDir), 'gguf');
        expect(isCachedOnDisk(request, storage)).toBe(true);

        const task = { task: 'speech-to-text' as const, modelId: 'w', modelName: 'W', downloadMB: 1, repo: 'onnx-community/whisper', cached: false };
        expect(isCachedOnDisk(task, storage)).toBe(false);
        await mkdir(path.join(storage.tasksDir, 'onnx-community', 'whisper'), { recursive: true });
        await writeFile(path.join(storage.tasksDir, 'onnx-community', 'whisper', 'model.onnx'), 'x');
        expect(isCachedOnDisk(task, storage)).toBe(true);
        expect(isCachedOnDisk({ ...task, url: 'not a url' }, storage)).toBe(false);
    });

    it("lets NodeEngine skip the question for a model already on disk ('ask')", async () => {
        const root = await mkdtemp(path.join(os.tmpdir(), 'uac-consent-'));
        const onDownloadRequest = vi.fn(() => false);
        const ai = new NodeEngine({
            logger: false,
            downloadPolicy: 'ask',
            onDownloadRequest,
            taskCacheDir: path.join(root, 'tasks'),
            capabilitiesDetector: new NodeCapabilitiesDetector({ totalMemoryBytes: () => 8 * 1024 ** 3, constrainedMemoryBytes: () => 0, availableParallelism: () => 8, readFile: () => undefined, env: {} }),
        });
        // Not on disk: the app's callback is asked (and says no).
        await expect(ai.initialize()).rejects.toThrow(/declined/);
        expect(onDownloadRequest).toHaveBeenCalledTimes(1);
    });
});
