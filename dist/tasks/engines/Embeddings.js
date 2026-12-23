import { PipelineTaskEngine } from '../TaskEngine.js';
/** Text → vectors for semantic search, RAG and clustering. */
export class Embeddings extends PipelineTaskEngine {
    constructor(options = {}) {
        super('embeddings', options);
    }
    async embed(texts, options = {}) {
        this.requireReady();
        const list = Array.isArray(texts) ? texts : [texts];
        if (list.length === 0)
            return [];
        const defaults = this.requireSelection().model.defaults ?? {};
        const prefix = options.kind === 'query' ? defaults.queryPrefix : options.kind === 'document' ? defaults.documentPrefix : undefined;
        const inputs = prefix ? list.map(text => `${prefix}${text}`) : list;
        const output = await this.runPipe(inputs, { pooling: defaults.pooling ?? 'mean', normalize: options.normalize ?? true });
        return output.tolist();
    }
    /** Rank documents by similarity to a query (cosine similarity on normalised vectors). */
    async rank(query, documents, topK = documents.length) {
        const [queryVector] = await this.embed(query, { kind: 'query' });
        const vectors = await this.embed(documents, { kind: 'document' });
        return vectors
            .map((vector, index) => ({ index, score: cosineSimilarity(queryVector, vector), document: documents[index] }))
            .sort((a, b) => b.score - a.score)
            .slice(0, topK);
    }
}
export function cosineSimilarity(a, b) {
    if (a.length !== b.length)
        throw new Error(`Vector sizes differ (${a.length} vs ${b.length})`);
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
//# sourceMappingURL=Embeddings.js.map