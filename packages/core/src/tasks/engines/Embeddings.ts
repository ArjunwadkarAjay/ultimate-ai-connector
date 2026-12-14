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
export class Embeddings extends PipelineTaskEngine<'embeddings'> {
    constructor(options: TaskEngineOptions = {}) {
        super('embeddings', options);
    }

    async embed(texts: string | string[], options: EmbedOptions = {}): Promise<number[][]> {
        this.requireReady();
        const list = Array.isArray(texts) ? texts : [texts];
        if (list.length === 0) return [];
        const defaults = this.requireSelection().model.defaults ?? {};
        const prefix = options.kind === 'query' ? defaults.queryPrefix : options.kind === 'document' ? defaults.documentPrefix : undefined;
        const inputs = prefix ? list.map(text => `${prefix}${text}`) : list;
        const output = await this.runPipe(inputs, { pooling: (defaults.pooling as string) ?? 'mean', normalize: options.normalize ?? true });
        return output.tolist();
    }

    /** Rank documents by similarity to a query (cosine similarity on normalised vectors). */
    async rank(query: string, documents: string[], topK = documents.length): Promise<RankedDocument[]> {
        const [queryVector] = await this.embed(query, { kind: 'query' });
        const vectors = await this.embed(documents, { kind: 'document' });
        return vectors
            .map((vector, index) => ({ index, score: cosineSimilarity(queryVector, vector), document: documents[index] }))
            .sort((a, b) => b.score - a.score)
            .slice(0, topK);
    }
}

export function cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) throw new Error(`Vector sizes differ (${a.length} vs ${b.length})`);
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
    }
    return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
