/**
 * A user-supplied model reference. Lets apps use any model, not just the catalog:
 *
 *   'qwen2.5-1.5b-instruct'                         catalog id
 *   'bartowski/Llama-3.2-3B-Instruct-GGUF'          Hugging Face repo (best GGUF for the device is picked)
 *   'hf:owner/repo@<revision>:path/model-Q4_K_M.gguf'  repo + optional revision and file
 *   'https://huggingface.co/owner/repo'             pasted Hub link (repo, blob or resolve URLs all work)
 *   'https://cdn.example.com/model.gguf'            any URL
 *   './models/model.gguf', '/abs/model.gguf'        local file (Node)
 *   'Llama-3.2-1B-Instruct-q4f16_1-MLC'             WebLLM model id (WebGPU)
 */
export type ModelReference = {
    kind: 'catalog';
    id: string;
} | {
    kind: 'hf';
    repo: string;
    revision?: string;
    file?: string;
} | {
    kind: 'url';
    url: string;
} | {
    kind: 'local';
    path: string;
} | {
    kind: 'mlc';
    modelId: string;
};
export declare function parseModelReference(input: string, catalogIds?: Iterable<string>): ModelReference;
