/**
 * Configuration for Universal Inference Bridge
 * These serve as fallback defaults. Configuration should ideally be passed in via InitializeOptions.
 */
// Default model URL - TinyLlama 1.1B (small, fast, reliable for testing)
export const DEFAULT_MODEL_URL = 'https://huggingface.co/TheBloke/TinyLlama-1.1B-Chat-v1.0-GGUF/resolve/main/tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf?download=true';
// Default WebLLM model ID
export const DEFAULT_WEBLLM_MODEL_ID = 'Llama-3-8B-Instruct-q4f32_1-MLC';
// Default configuration constants
export const DEFAULT_CONTEXT_SIZE = 2048;
export const DEFAULT_KV_CACHE_DTYPE = 'f16';
export const DEFAULT_FLASH_ATTENTION = true;
export const DEFAULT_OFFLOAD_LAYERS = 32;
//# sourceMappingURL=config.js.map