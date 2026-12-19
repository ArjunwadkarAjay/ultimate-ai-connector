import { DeviceProfile } from './AbstractCapabilitiesDetector.js';
import { DeviceTier, RuntimePlatform } from './ModelRegistry.js';
import { RouterOptions, SmartRouter } from './SmartRouter.js';
import {
    CustomTaskModel,
    DEFAULT_TASK_CATALOG,
    DTypeSpec,
    getTaskModel,
    MODEL_TASKS,
    ModelTask,
    TaskCatalog,
    TaskDevice,
    TaskModel,
    TaskModelChoice,
    TaskTierModels,
    UNSUPPORTED_TASKS,
    UnsupportedTask,
} from '../catalog/TaskCatalog.js';
import { ModelReference, parseModelReference } from '../catalog/ModelReference.js';
import { familyNames, lineupCandidates } from '../catalog/Lineup.js';

export interface TaskRouterOptions extends Pick<RouterOptions, 'maxTier' | 'respectBattery' | 'prioritizeSpeed'> {
    platform?: RuntimePlatform;
    catalog?: TaskCatalog;
    /**
     * Use a specific model: a task-catalog id ('whisper-small'), any Hugging Face repo with
     * transformers.js ONNX weights ('onnx-community/whisper-large-v3-turbo', 'hf:owner/repo@rev'),
     * a folder URL, a local folder, or an object with details (`{ source, sizeMB, license, dtypes, … }`).
     */
    model?: TaskModelChoice;
    /**
     * Use one of the task's model families from the catalog (e.g. `moonshine` for speech-to-text,
     * `e5` for embeddings) instead of the default one-model-per-tier lineup.
     */
    family?: string;
    /** Choose the model per device tier: `{ 0: 'whisper-tiny', 3: 'onnx-community/whisper-large-v3-turbo' }`. Wins over `family`. */
    tierModels?: TaskTierModels;
    /** Force a device instead of choosing one. */
    device?: TaskDevice;
    /** Force a precision (e.g. 'q4', 'fp16'). */
    dtype?: DTypeSpec;
    /** Share of usable memory a task model may take (the rest stays for the app and other models). Default 0.6. */
    memoryShare?: number;
}

export interface TaskSelection {
    task: ModelTask;
    platform: RuntimePlatform;
    tier: DeviceTier;
    model: TaskModel;
    device: TaskDevice;
    dtype: DTypeSpec;
    downloadMB: number;
    estimatedMemoryGB: number;
    /** True when the model came from the user (`model` option) instead of the catalog. */
    userSelected: boolean;
    warnings: string[];
    reasons: string[];
    candidates: Array<{ id: string; accepted: boolean; rejectedBecause: string[] }>;
}

export class TaskUnsupportedError extends Error {
    constructor(public readonly task: string, public readonly reason: string) {
        super(`"${task}" is not available on this device: ${reason}`);
        this.name = 'TaskUnsupportedError';
    }
}

export interface TaskSupport {
    supported: boolean;
    modelId?: string;
    modelName?: string;
    device?: TaskDevice;
    downloadMB?: number;
    reason?: string;
}

export class TaskRouter {
    /** Pick the model, device and precision for a task on this device. Throws TaskUnsupportedError if impossible. */
    static select(task: ModelTask | UnsupportedTask, profile: DeviceProfile, options: TaskRouterOptions = {}): TaskSelection {
        if (task in UNSUPPORTED_TASKS) throw new TaskUnsupportedError(task, UNSUPPORTED_TASKS[task as UnsupportedTask]);
        if (!MODEL_TASKS.includes(task as ModelTask)) throw new TaskUnsupportedError(task, 'unknown task');
        const modelTask = task as ModelTask;
        const platform = options.platform ?? 'browser';
        const catalog = options.catalog ?? DEFAULT_TASK_CATALOG;
        const { tier, reasons } = SmartRouter.decideTier(profile, platform, {
            maxTier: options.maxTier, respectBattery: options.respectBattery, prioritizeSpeed: options.prioritizeSpeed,
        });
        const warnings: string[] = [];

        let candidates: TaskModel[];
        let userSelected = false;
        let familyIds = new Set<string>();
        const family = options.family?.toLowerCase();
        const picked = options.model ?? options.tierModels?.[tier];
        if (picked) {
            userSelected = true;
            if (!options.model) reasons.push(`tierModels[${tier}] selects ${typeof picked === 'string' ? picked : picked.source}`);
            candidates = [TaskRouter.userModel(modelTask, picked, catalog)];
        } else {
            const families = catalog.families?.[platform]?.[modelTask];
            if (family && !families?.[family]) {
                const known = familyNames(families);
                throw new TaskUnsupportedError(modelTask, `no "${family}" family for ${modelTask}${known.length ? ` (available: ${known.join(', ')})` : ' (this task has only the default lineup)'}`);
            }
            const lineup = lineupCandidates(catalog.tiers[platform][modelTask] ?? {}, families, tier, family);
            familyIds = lineup.familyIds;
            candidates = lineup.ids.map(id => getTaskModel(catalog, id)).filter((model): model is TaskModel => Boolean(model));
            if (candidates.length > 0) {
                // Last resort for very small devices: the task's smaller catalog models, largest first.
                const smallest = Math.min(...candidates.map(model => model.sizeMB));
                candidates.push(...catalog.models
                    .filter(model => model.tasks.includes(modelTask) && !lineup.ids.includes(model.id) && model.sizeMB < smallest)
                    .sort((a, b) => b.sizeMB - a.sizeMB));
            }
        }
        if (candidates.length === 0) {
            const reason = modelTask === 'text-to-image'
                ? platform === 'node'
                    ? 'on-device image generation needs WebGPU, which Node.js does not have; use a cloud API (apiConfig)'
                    : 'image generation needs WebGPU and at least a tier-3 device (8GB + capable GPU)'
                : `no ${modelTask} model is configured for tier ${tier}`;
            throw new TaskUnsupportedError(modelTask, reason);
        }

        const usable = profile.usableMemoryGB ?? profile.memoryGB * (platform === 'node' ? 0.7 : 0.75);
        const budgetGB = usable * (options.memoryShare ?? 0.6);
        const tabLimit = platform === 'browser' ? profile.browserTabMemoryLimitGB ?? 4 : Infinity;
        const freeStorageGB = platform === 'browser' && profile.storage?.quotaGB !== undefined
            ? Math.max(0, profile.storage.quotaGB - (profile.storage.usageGB ?? 0)) * 0.8
            : undefined;
        const hasF16 = profile.gpu?.hasF16 ?? profile.capabilities.webgpuFeatures?.includes('shader-f16') ?? true;

        const report: TaskSelection['candidates'] = [];
        let chosen: Omit<TaskSelection, 'task' | 'platform' | 'tier' | 'warnings' | 'reasons' | 'candidates' | 'userSelected'> | undefined;
        for (const model of candidates) {
            const rejected: string[] = [];
            const device = options.device ?? TaskRouter.chooseDevice(model, profile, platform);
            if (model.requiresWebGPU && device !== 'webgpu') {
                rejected.push(platform === 'node' ? 'needs WebGPU (not available in Node.js)' : 'needs WebGPU, which this browser/GPU does not provide');
            }
            if (device === 'webgpu' && !profile.capabilities.hasWebGPU) rejected.push('WebGPU was requested but is not available');
            const dtype = options.dtype ?? TaskRouter.chooseDtype(model, device, hasF16);
            const downloadMB = device === 'webgpu' ? model.gpuSizeMB ?? model.sizeMB * 2 : model.sizeMB;
            const estimatedMemoryGB = (downloadMB * 1.5 + 150) / 1024;
            if (estimatedMemoryGB > budgetGB) rejected.push(`needs ~${estimatedMemoryGB.toFixed(2)}GB, budget ${budgetGB.toFixed(2)}GB`);
            if (estimatedMemoryGB > tabLimit) rejected.push(`exceeds the ${tabLimit}GB tab memory limit`);
            if (freeStorageGB !== undefined && downloadMB / 1024 > freeStorageGB) rejected.push(`${downloadMB}MB download exceeds free browser storage`);

            const accepted = rejected.length === 0 && !chosen;
            report.push({ id: model.id, accepted, rejectedBecause: rejected });
            if (accepted) chosen = { model, device, dtype, downloadMB, estimatedMemoryGB };
        }

        if (!chosen) {
            if (userSelected) {
                // The user asked for this model explicitly: honour it, but say why it may fail.
                const model = candidates[0];
                const device = options.device ?? TaskRouter.chooseDevice(model, profile, platform);
                const downloadMB = device === 'webgpu' ? model.gpuSizeMB ?? model.sizeMB * 2 : model.sizeMB;
                if (model.requiresWebGPU && device !== 'webgpu') throw new TaskUnsupportedError(modelTask, report[0].rejectedBecause.join('; '));
                warnings.push(`${model.name} may not run well here: ${report[0].rejectedBecause.join('; ')}`);
                chosen = { model, device, dtype: options.dtype ?? TaskRouter.chooseDtype(model, device, hasF16), downloadMB, estimatedMemoryGB: (downloadMB * 1.5 + 150) / 1024 };
                report[0].accepted = true;
            } else {
                throw new TaskUnsupportedError(modelTask, report.map(r => `${r.id}: ${r.rejectedBecause.join('; ')}`).join(' | '));
            }
        }

        if (family && !familyIds.has(chosen.model.id)) warnings.push(`No ${family} model fits this device (tier ${tier}); using ${chosen.model.name} instead.`);
        if (!options.device && chosen.device === 'wasm' && chosen.model.preferGpu && profile.capabilities.hasWebGPU && profile.browser?.mobile) {
            reasons.push('Phone: runs on the CPU (WASM), as WebGPU on phone GPUs is not reliable for these models yet; pass device: \'webgpu\' to try it.');
        }
        return { task: modelTask, platform, tier, userSelected, warnings, reasons, candidates: report, ...chosen };
    }

    /** Which tasks this device can do, with the model each would use: drives capability UIs. */
    static getSupport(profile: DeviceProfile, options: Omit<TaskRouterOptions, 'model' | 'family' | 'tierModels'> = {}): Record<ModelTask | UnsupportedTask, TaskSupport> {
        const result = {} as Record<ModelTask | UnsupportedTask, TaskSupport>;
        for (const task of MODEL_TASKS) {
            try {
                const selection = TaskRouter.select(task, profile, options);
                result[task] = { supported: true, modelId: selection.model.id, modelName: selection.model.name, device: selection.device, downloadMB: selection.downloadMB };
            } catch (error) {
                result[task] = { supported: false, reason: error instanceof TaskUnsupportedError ? error.reason : String(error) };
            }
        }
        for (const [task, reason] of Object.entries(UNSUPPORTED_TASKS)) result[task as UnsupportedTask] = { supported: false, reason };
        return result;
    }

    static chooseDevice(model: TaskModel, profile: DeviceProfile, platform: RuntimePlatform): TaskDevice {
        if (platform === 'node') return 'cpu';
        if (!profile.capabilities.hasWebGPU) return 'wasm';
        if (model.requiresWebGPU) return 'webgpu';
        // ONNX Runtime's WebGPU backend is not reliable on phone GPUs yet (kernels fail to build, the device is
        // lost when the tab goes to the background), so phones run these models on the CPU unless asked otherwise.
        if (model.preferGpu && !profile.browser?.mobile) return 'webgpu';
        return 'wasm';
    }

    static chooseDtype(model: TaskModel, device: TaskDevice, hasF16: boolean): DTypeSpec {
        const d = model.dtypes ?? {};
        if (device === 'webgpu') return hasF16 ? d.webgpu ?? 'fp16' : d.webgpuNoF16 ?? 'fp32';
        if (device === 'wasm') return d.wasm ?? 'q8';
        return d.cpu ?? 'q8';
    }

    /** A catalog id, a Hugging Face repo, a folder URL or a local folder, optionally with details. */
    private static userModel(task: ModelTask, choice: TaskModelChoice, catalog: TaskCatalog): TaskModel {
        const spec: CustomTaskModel = typeof choice === 'string' ? { source: choice } : choice;
        if (!spec || typeof spec.source !== 'string' || !spec.source.trim()) {
            throw new TaskUnsupportedError(task, 'a custom model needs a `source` (catalog id, Hugging Face repo, folder URL or local folder)');
        }
        const { source, ...details } = spec;
        const known = getTaskModel(catalog, source);
        if (known) {
            if (!known.tasks.includes(task)) throw new TaskUnsupportedError(task, `model "${source}" does not support ${task} (it supports ${known.tasks.join(', ')})`);
            return { ...known, ...details, id: details.id ?? known.id };
        }
        let parsed: ModelReference;
        try {
            parsed = parseModelReference(source);
        } catch {
            parsed = { kind: 'catalog', id: source };
        }
        let location: Pick<TaskModel, 'repo' | 'revision' | 'baseUrl' | 'localPath'>;
        if (parsed.kind === 'hf') {
            location = { repo: parsed.repo, revision: parsed.revision ?? 'main' };
        } else if (parsed.kind === 'url' || parsed.kind === 'local') {
            const where = parsed.kind === 'url' ? parsed.url : parsed.path;
            if (/\.(onnx|gguf|bin|safetensors)$/i.test(where)) {
                throw new TaskUnsupportedError(task, `"${source}" is a single file; ${task} models are folders (config.json, onnx/…). Point at the folder`);
            }
            const trimmed = where.replace(/[\\/]+$/, '');
            const cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
            const name = trimmed.slice(cut + 1);
            const parent = cut >= 0 ? trimmed.slice(0, cut + 1) : './';
            // Folder sources have no revisions; the folder's own contents are used.
            location = parsed.kind === 'url'
                ? { repo: name, revision: 'main', baseUrl: parent }
                : { repo: name, revision: 'main', localPath: parent };
        } else {
            throw new TaskUnsupportedError(task, `"${source}" is not a task-catalog id, a Hugging Face repo, a folder URL or a local folder`);
        }
        const name = details.name ?? location.repo;
        const runtime: TaskModel['runtime'] = details.runtime
            ?? (task === 'text-to-image' ? 'janus' : task === 'image-text-to-text' || (task === 'video-to-text' && !/caption/i.test(name)) ? 'vlm' : 'pipeline');
        return {
            parametersMillion: 0,
            sizeMB: 200,
            license: 'see-model-card',
            preferGpu: true,
            requiresWebGPU: task === 'text-to-image',
            pipelineTask: PIPELINE_FOR_TASK[task],
            ...details,
            ...location,
            id: details.id ?? source,
            name,
            tasks: [task],
            runtime,
            custom: true,
        };
    }
}

const PIPELINE_FOR_TASK: Record<ModelTask, string | undefined> = {
    'speech-to-text': 'automatic-speech-recognition',
    'text-to-speech': 'text-to-speech',
    embeddings: 'feature-extraction',
    'image-to-text': 'image-to-text',
    'image-text-to-text': undefined,
    'image-classification': 'image-classification',
    'object-detection': 'object-detection',
    'image-upscale': 'image-to-image',
    'text-to-image': undefined,
    'video-to-text': 'image-to-text',
};
