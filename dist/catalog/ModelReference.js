const REPO = /^[A-Za-z0-9][\w.-]*\/[A-Za-z0-9][\w.-]*$/;
const HUB_HOSTS = new Set(['huggingface.co', 'www.huggingface.co', 'hf.co']);
export function parseModelReference(input, catalogIds = []) {
    const ref = input.trim();
    if (!ref)
        throw new Error('Model reference is empty');
    if (new Set(catalogIds).has(ref))
        return { kind: 'catalog', id: ref };
    if (/^https?:\/\//i.test(ref)) {
        const url = new URL(ref);
        if (HUB_HOSTS.has(url.hostname)) {
            const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
            if (parts.length === 2)
                return { kind: 'hf', repo: `${parts[0]}/${parts[1]}` };
            if (parts.length === 4 && parts[2] === 'tree')
                return { kind: 'hf', repo: `${parts[0]}/${parts[1]}`, revision: parts[3] };
            if (parts.length >= 5 && (parts[2] === 'blob' || parts[2] === 'resolve')) {
                return { kind: 'hf', repo: `${parts[0]}/${parts[1]}`, revision: parts[3], file: parts.slice(4).join('/') };
            }
        }
        return { kind: 'url', url: ref };
    }
    if (/^hf:/i.test(ref) || /^(?:hf\.co|huggingface\.co)\//i.test(ref)) {
        const body = ref.replace(/^hf:/i, '').replace(/^(?:hf\.co|huggingface\.co)\//i, '');
        // owner/repo[@revision][:file]
        const match = body.match(/^([^@:]+\/[^@:]+?)(?:@([^:]+))?(?::(.+))?$/);
        if (!match || !REPO.test(match[1]))
            throw new Error(`Invalid Hugging Face reference "${input}". Use hf:owner/repo[@revision][:file.gguf]`);
        return { kind: 'hf', repo: match[1], revision: match[2], file: match[3] };
    }
    if (/^(?:\.{1,2}[\\/]|[\\/]|~[\\/]|[A-Za-z]:[\\/]|file:)/.test(ref)) {
        return { kind: 'local', path: ref.replace(/^file:\/\//, '') };
    }
    if (/-MLC(?:-\w+)?$/.test(ref))
        return { kind: 'mlc', modelId: ref };
    if (REPO.test(ref))
        return { kind: 'hf', repo: ref };
    const bare = ref.match(/^([A-Za-z0-9][\w.-]*\/[A-Za-z0-9][\w.-]*)(?:@([^:\s]+))?(?::(\S+))?$/);
    if (bare && (bare[2] || bare[3]))
        return { kind: 'hf', repo: bare[1], revision: bare[2], file: bare[3] };
    // Bare file names are treated as local files ("model.gguf").
    if (/\.(gguf|bin|onnx)$/i.test(ref))
        return { kind: 'local', path: ref };
    throw new Error(`Unrecognised model "${input}". Use a catalog id, a Hugging Face repo (owner/repo), a URL, a local path, or a WebLLM "-MLC" id.`);
}
//# sourceMappingURL=ModelReference.js.map