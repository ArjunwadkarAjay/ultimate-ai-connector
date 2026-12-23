import { DeviceProfile } from './AbstractCapabilitiesDetector.js';
import { DeviceTier, RuntimePlatform } from './ModelRegistry.js';
import { RouterOptions } from './SmartRouter.js';
import { DTypeSpec, ModelTask, TaskCatalog, TaskDevice, TaskModel, TaskModelChoice, TaskTierModels, UnsupportedTask } from '../catalog/TaskCatalog.js';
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
    candidates: Array<{
        id: string;
        accepted: boolean;
        rejectedBecause: string[];
    }>;
}
export declare class TaskUnsupportedError extends Error {
    readonly task: string;
    readonly reason: string;
    constructor(task: string, reason: string);
}
export interface TaskSupport {
    supported: boolean;
    modelId?: string;
    modelName?: string;
    device?: TaskDevice;
    downloadMB?: number;
    reason?: string;
}
export declare class TaskRouter {
    /** Pick the model, device and precision for a task on this device. Throws TaskUnsupportedError if impossible. */
    static select(task: ModelTask | UnsupportedTask, profile: DeviceProfile, options?: TaskRouterOptions): TaskSelection;
    /** Which tasks this device can do, with the model each would use: drives capability UIs. */
    static getSupport(profile: DeviceProfile, options?: Omit<TaskRouterOptions, 'model' | 'family' | 'tierModels'>): Record<ModelTask | UnsupportedTask, TaskSupport>;
    static chooseDevice(model: TaskModel, profile: DeviceProfile, platform: RuntimePlatform): TaskDevice;
    static chooseDtype(model: TaskModel, device: TaskDevice, hasF16: boolean): DTypeSpec;
    /** A catalog id, a Hugging Face repo, a folder URL or a local folder, optionally with details. */
    private static userModel;
}
