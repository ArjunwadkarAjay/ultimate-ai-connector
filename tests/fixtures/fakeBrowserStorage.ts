/** In-memory Cache Storage, OPFS, Storage API and Cross-Origin Storage for unit tests. */
export function fakeCaches() {
    const stores = new Map<string, Map<string, Response>>();
    const open = async (name: string) => {
        if (!stores.has(name)) stores.set(name, new Map());
        const map = stores.get(name)!;
        const key = (r: any) => (typeof r === 'string' ? r : r.url);
        return {
            match: async (r: any) => map.get(key(r))?.clone(),
            put: async (r: any, response: Response) => void map.set(key(r), response),
            delete: async (r: any) => map.delete(key(r)),
            keys: async () => [...map.keys()].map(url => ({ url })),
        };
    };
    return {
        stores,
        caches: { open, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name) },
    };
}

export function fakeOpfs(files: Record<string, { size: number; url?: string }>) {
    const entries = new Map<string, { size: number; text?: string }>();
    for (const [name, f] of Object.entries(files)) {
        entries.set(name, { size: f.size });
        if (f.url) entries.set(`__metadata__${name}`, { size: 10, text: JSON.stringify({ originalURL: f.url }) });
    }
    const handle = (name: string) => ({ kind: 'file', getFile: async () => ({ size: entries.get(name)!.size, text: async () => entries.get(name)!.text ?? '' }) });
    const dir = {
        async *entries() {
            for (const name of [...entries.keys()]) yield [name, handle(name)];
        },
        getFileHandle: async (name: string) => {
            if (!entries.has(name)) throw new Error('NotFoundError');
            return handle(name);
        },
        removeEntry: async (name: string) => void entries.delete(name),
    };
    return { entries, root: { getDirectoryHandle: async (name: string) => { if (name !== 'cache') throw new Error('NotFoundError'); return dir; } } };
}

export function fakeCrossOriginStorage() {
    const files = new Map<string, { blob: Blob; origins: unknown }>();
    const calls: Array<{ value: string; options?: any }> = [];
    return {
        files,
        calls,
        api: {
            requestFileHandle: async (descriptor: { algorithm: string; value: string }, options?: { create?: boolean; origins?: unknown }) => {
                calls.push({ value: descriptor.value, options });
                if (descriptor.algorithm !== 'SHA-256') throw new TypeError('bad algorithm');
                const existing = files.get(descriptor.value);
                if (!existing && !options?.create) throw new DOMException('not found', 'NotFoundError');
                return {
                    getFile: async () => existing!.blob,
                    createWritable: async () => {
                        const parts: BlobPart[] = [];
                        return { write: async (b: BlobPart) => void parts.push(b), close: async () => void files.set(descriptor.value, { blob: new Blob(parts), origins: options?.origins }) };
                    },
                };
            },
        },
    };
}

export async function sha256(text: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
