import type { DeviceTier, RuntimePlatform } from '../utils/ModelRegistry.js';
import { DEFAULT_MODEL_CATALOG_DATA } from './defaultCatalog.js';
import { FamilyLineups, TierLineup, validateLineup } from './Lineup.js';

/** On-device tasks beyond text generation (run with transformers.js / ONNX Runtime). */
export type ModelTask =
    | 'speech-to-text'
    | 'text-to-speech'
    | 'embeddings'
    | 'image-to-text'
    | 'image-text-to-text'
    | 'image-classification'
    | 'object-detection'
    | 'image-upscale'
    | 'text-to-image'
    | 'video-to-text';

/** Tasks people ask for that no small open model can do on-device today. */
export type UnsupportedTask = 'text-to-video' | 'text-to-music';

export const MODEL_TASKS: ModelTask[] = [
    'speech-to-text', 'text-to-speech', 'embeddings', 'image-to-text', 'image-text-to-text',
    'image-classification', 'object-detection', 'image-upscale', 'text-to-image', 'video-to-text',
];

export const UNSUPPORTED_TASKS: Record<UnsupportedTask, string> = {
    'text-to-video': 'No open video-generation model is small enough to run in a browser or on a CPU today. Use a cloud API.',
    'text-to-music': 'No open music-generation model has a supported ONNX/WebGPU runtime in transformers.js yet. Use a cloud API.',
};

/** ONNX precision: one dtype for all model files, or one per file (e.g. `{ encoder_model: 'fp32', decoder_model_merged: 'q4' }`). */
export type DTypeSpec = string | Record<string, string>;
export type TaskDevice = 'webgpu' | 'wasm' | 'cpu';

export interface TaskModel {
    id: string;
    name: string;
    tasks: ModelTask[];
    /** Hugging Face repository with ONNX weights (transformers.js layout). */
    repo: string;
    revision: string;
    /** How the model is driven: a transformers.js pipeline, a vision-language model, or Janus image generation. */
    runtime: 'pipeline' | 'vlm' | 'janus';
    /** transformers.js pipeline name (runtime 'pipeline'). */
    pipelineTask?: string;
    parametersMillion: number;
    /** Approximate download at the CPU/WASM precision, in MB. */
    sizeMB: number;
    /** Approximate download at the WebGPU precision, in MB (defaults to sizeMB × 2). */
    gpuSizeMB?: number;
    license: string;
    languages?: 'en' | 'multilingual';
    /** Prefer WebGPU when available (heavier models). Light models run fine on WASM. */
    preferGpu?: boolean;
    /** Cannot run without WebGPU (too slow on CPU). */
    requiresWebGPU?: boolean;
    /** Precision per device. Defaults: webgpu fp16, webgpu without shader-f16 fp32, wasm/cpu q8. */
    dtypes?: Partial<Record<'webgpu' | 'webgpuNoF16' | 'wasm' | 'cpu', DTypeSpec>>;
    /** Model-specific defaults (speaker embeddings, pooling, query prefixes, …). */
    defaults?: Record<string, unknown>;
    /** Load from this folder URL (laid out like a Hugging Face repo) instead of the Hub. */
    baseUrl?: string;
    /** Load from this local folder (Node path, or a same-origin path in browsers) instead of the Hub. */
    localPath?: string;
    /** Brought by the app (not a catalog entry): never rewritten to `mirrorOrg`. */
    custom?: boolean;
}

/**
 * A task model the app brings, with as many details as it knows. `source` says where it is:
 *
 *   'whisper-small'                                   a catalog id (the other fields override the entry)
 *   'onnx-community/whisper-large-v3-turbo'           a Hugging Face repo with transformers.js ONNX weights
 *   'hf:owner/repo@<commit>'                          the same, pinned to a commit
 *   'https://cdn.example.com/models/my-whisper/'      a folder URL laid out like a Hugging Face repo
 *   './models/my-whisper', '/models/my-whisper'       a local folder (Node), or a same-origin path (browser)
 *
 * The details make routing and loading exact: `sizeMB` / `gpuSizeMB` for the fit check, `dtypes`,
 * `pipelineTask` and `runtime` for loading, `defaults` for model options, `license` for reporting.
 */
export interface CustomTaskModel extends Partial<Omit<TaskModel, 'tasks' | 'repo' | 'baseUrl' | 'localPath' | 'custom'>> {
    source: string;
}

/** A task model choice: a reference string, or a model with details. */
export type TaskModelChoice = string | CustomTaskModel;

/** A model choice per device tier (tiers left out keep the lineup). */
export type TaskTierModels = Partial<Record<DeviceTier, TaskModelChoice>>;

export interface TaskCatalog {
    models: TaskModel[];
    /**
     * One default model per tier, per task and platform. A tier left out uses the nearest lower
     * tier's model; a task with no model at or below a tier is unsupported there (e.g. text-to-image).
     */
    tiers: Record<RuntimePlatform, Record<ModelTask, TierLineup>>;
    /** Optional alternative lineups per task, e.g. `{ 'speech-to-text': { moonshine: { 0: 'moonshine-base' } } }`. */
    families?: Partial<Record<RuntimePlatform, Partial<Record<ModelTask, FamilyLineups>>>>;
}

export const DEFAULT_TASK_CATALOG: TaskCatalog = (DEFAULT_MODEL_CATALOG_DATA as unknown as { tasks: TaskCatalog }).tasks;

export function getTaskModel(catalog: TaskCatalog, id: string): TaskModel | undefined {
    return catalog.models.find(model => model.id === id);
}

export function validateTaskCatalog(catalog: unknown): string[] {
    const errors: string[] = [];
    const c = catalog as Partial<TaskCatalog> | undefined;
    if (!c || !Array.isArray(c.models)) return ['tasks.models must be an array'];
    const ids = new Set<string>();
    c.models.forEach((m, i) => {
        const where = `tasks.models[${i}]`;
        if (!m || typeof m.id !== 'string' || !m.id) return void errors.push(`${where}.id must be a non-empty string`);
        if (ids.has(m.id)) errors.push(`${where}.id "${m.id}" is duplicated`);
        ids.add(m.id);
        if (!/^[\w.-]+\/[\w.-]+$/.test(m.repo ?? '')) errors.push(`${where}.repo must look like owner/name`);
        if (!Array.isArray(m.tasks) || m.tasks.length === 0 || m.tasks.some(t => !MODEL_TASKS.includes(t))) errors.push(`${where}.tasks must list known tasks`);
        if (!['pipeline', 'vlm', 'janus'].includes(m.runtime)) errors.push(`${where}.runtime is invalid`);
        if (m.runtime === 'pipeline' && !m.pipelineTask) errors.push(`${where}.pipelineTask is required for pipeline models`);
        if (!(m.sizeMB > 0)) errors.push(`${where}.sizeMB must be positive`);
        if (!m.license) errors.push(`${where}.license is required`);
    });
    const accepts = (task: ModelTask) => (id: string) => {
        const model = c.models!.find(m => m.id === id);
        if (!model) return `references unknown model "${id}"`;
        return model.tasks.includes(task) ? undefined : `"${id}" does not support ${task}`;
    };
    for (const platform of ['browser', 'node'] as const) {
        for (const task of MODEL_TASKS) {
            const lineup = c.tiers?.[platform]?.[task];
            if (!lineup) {
                errors.push(`tasks.tiers.${platform}.${task} is missing`);
                continue;
            }
            errors.push(...validateLineup(lineup, `tasks.tiers.${platform}.${task}`, accepts(task), false));
            for (const [family, familyLineup] of Object.entries(c.families?.[platform]?.[task] ?? {})) {
                errors.push(...validateLineup(familyLineup, `tasks.families.${platform}.${task}.${family}`, accepts(task), false));
            }
        }
    }
    return errors;
}
