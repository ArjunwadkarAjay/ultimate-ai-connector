import type { TaskSelection } from '../deps.js';
import type { TransformersModule } from '../runtime.js';
/** Runs a transformers.js vision-language model (SmolVLM, Idefics3, …) with its chat template. */
export declare class VlmRunner {
    private processor;
    private model;
    load(t: TransformersModule, repo: string, selection: TaskSelection, progress?: (event: any) => void): Promise<void>;
    ask(images: any[], question: string, maxNewTokens?: number): Promise<string>;
    dispose(): Promise<void>;
}
