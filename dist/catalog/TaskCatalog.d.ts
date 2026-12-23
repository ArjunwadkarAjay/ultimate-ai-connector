import type { DeviceTier, RuntimePlatform } from '../utils/ModelRegistry.js';
import { FamilyLineups, TierLineup } from './Lineup.js';
/** On-device tasks beyond text generation (run with transformers.js / ONNX Runtime). */
export type ModelTask = 'speech-to-text' | 'text-to-speech' | 'embeddings' | 'image-to-text' | 'image-text-to-text' | 'image-classification' | 'object-detection' | 'image-upscale' | 'text-to-image' | 'video-to-text';
/** Tasks people ask for that no small open model can do on-device today. */
export type UnsupportedTask = 'text-to-video' | 'text-to-music';
export declare const MODEL_TASKS: ModelTask[];
export declare const UNSUPPORTED_TASKS: Record<UnsupportedTask, string>;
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
export declare const DEFAULT_TASK_CATALOG: TaskCatalog;
export declare function getTaskModel(catalog: TaskCatalog, id: string): TaskModel | undefined;
export declare function validateTaskCatalog(catalog: unknown): string[];
