import dotenv from 'dotenv';
import type { ApiConfig, DeviceTier } from '@ultimate-ai-connector/core';
dotenv.config();

function int(name: string, fallback: number): number {
    const value = Number.parseInt(process.env[name] ?? '', 10);
    return Number.isFinite(value) ? value : fallback;
}

import { parseTierModels } from '@ultimate-ai-connector/node';
export { parseTierModels };

/**
 * DOWNLOAD_POLICY: 'auto' (default) downloads the model on start; 'never' only uses models already on
 * disk (offline or locked-down servers). A server has nobody to ask, so 'ask' is not offered here.
 */
export function parseDownloadPolicy(value: string | undefined): 'auto' | 'never' {
    return value?.trim().toLowerCase() === 'never' ? 'never' : 'auto';
}

const origins = (process.env.ALLOWED_ORIGINS || '*').split(',').map(s => s.trim()).filter(Boolean);

export const config = {
    port: int('PORT', 3000),
    host: process.env.HOST || '0.0.0.0',
    /** Model family lineup: smollm, qwen, llama or phi (PREFERRED_FAMILY still works). */
    family: process.env.MODEL_FAMILY || process.env.PREFERRED_FAMILY || undefined,
    prioritizeSpeed: process.env.PRIORITIZE_SPEED === 'true',
    /** Explicit GGUF URL or local path; skips the catalog. */
    modelUrl: process.env.MODEL_URL || undefined,
    modelSha256: process.env.MODEL_SHA256 || undefined,
    /** Remote catalog JSON (e.g. hosted in your Hugging Face org). */
    catalogUrl: process.env.CATALOG_URL || undefined,
    /** Download catalog models from this Hugging Face org (your mirror). */
    mirrorOrg: process.env.MIRROR_ORG || undefined,
    summaryThreshold: int('SUMMARY_THRESHOLD', 15),
    summaryMaxTokens: int('SUMMARY_MAX_TOKENS', 200),
    defaultMaxTokens: int('DEFAULT_MAX_TOKENS', 512),
    maxTokensLimit: int('MAX_TOKENS_LIMIT', 2048),
    retentionCount: int('RETENTION_COUNT', 6),
    maxInputChars: int('MAX_INPUT_CHARS', 32_000),
    maxDocumentChars: int('MAX_DOCUMENT_CHARS', 100_000),
    maxHistoryMessages: int('MAX_HISTORY_MESSAGES', 100),
    allowedOrigins: origins,
    apiConfig: process.env.API_KEY ? {
        provider: (process.env.API_PROVIDER as ApiConfig['provider']) || 'openai',
        apiKey: process.env.API_KEY,
        modelName: process.env.API_MODEL,
        baseUrl: process.env.API_BASE_URL,
    } as ApiConfig : undefined,
    /** Model per tier, e.g. TIER_MODELS="0=smollm2-360m-instruct,4=bartowski/Qwen2.5-7B-Instruct-GGUF". */
    tierModels: parseTierModels(process.env.TIER_MODELS),
    downloadPolicy: parseDownloadPolicy(process.env.DOWNLOAD_POLICY),
};

export type BackendConfig = typeof config;
