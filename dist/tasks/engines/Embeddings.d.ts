import { PipelineTaskEngine, TaskEngineOptions } from '../TaskEngine.js';
export interface EmbedOptions {
    /** 'query' and 'document' add the model's prefixes (e.g. E5's "query: " / "passage: "). */
    kind?: 'query' | 'document';
    normalize?: boolean;
}
export interface RankedDocument {
    index: number;
    score: number;
    document: string;
}
/** Text → vectors for semantic search, RAG and clustering. */
export declare class Embeddings extends PipelineTaskEngine<'embeddings'> {
    constructor(options?: TaskEngineOptions);
    embed(texts: string | string[], options?: EmbedOptions): Promise<number[][]>;
    /** Rank documents by similarity to a query (cosine similarity on normalised vectors). */
    rank(query: string, documents: string[], topK?: number): Promise<RankedDocument[]>;
}
export declare function cosineSimilarity(a: number[], b: number[]): number;
