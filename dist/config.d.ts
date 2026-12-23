/**
 * Configuration for Universal Inference Bridge
 * These serve as fallback defaults. Configuration should ideally be passed in via InitializeOptions.
 */
export declare const DEFAULT_MODEL_URL = "https://huggingface.co/TheBloke/TinyLlama-1.1B-Chat-v1.0-GGUF/resolve/main/tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf?download=true";
export declare const DEFAULT_WEBLLM_MODEL_ID = "Llama-3-8B-Instruct-q4f32_1-MLC";
export declare const DEFAULT_CONTEXT_SIZE = 2048;
export declare const DEFAULT_KV_CACHE_DTYPE = "f16";
export declare const DEFAULT_FLASH_ATTENTION = true;
export declare const DEFAULT_OFFLOAD_LAYERS = 32;
