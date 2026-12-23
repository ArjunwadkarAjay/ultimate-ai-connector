import { DEFAULT_MODEL_CATALOG_DATA } from './defaultCatalog.js';
import { validateLineup } from './Lineup.js';
export const MODEL_TASKS = [
    'speech-to-text', 'text-to-speech', 'embeddings', 'image-to-text', 'image-text-to-text',
    'image-classification', 'object-detection', 'image-upscale', 'text-to-image', 'video-to-text',
];
export const UNSUPPORTED_TASKS = {
    'text-to-video': 'No open video-generation model is small enough to run in a browser or on a CPU today. Use a cloud API.',
    'text-to-music': 'No open music-generation model has a supported ONNX/WebGPU runtime in transformers.js yet. Use a cloud API.',
};
export const DEFAULT_TASK_CATALOG = DEFAULT_MODEL_CATALOG_DATA.tasks;
export function getTaskModel(catalog, id) {
    return catalog.models.find(model => model.id === id);
}
export function validateTaskCatalog(catalog) {
    const errors = [];
    const c = catalog;
    if (!c || !Array.isArray(c.models))
        return ['tasks.models must be an array'];
    const ids = new Set();
    c.models.forEach((m, i) => {
        const where = `tasks.models[${i}]`;
        if (!m || typeof m.id !== 'string' || !m.id)
            return void errors.push(`${where}.id must be a non-empty string`);
        if (ids.has(m.id))
            errors.push(`${where}.id "${m.id}" is duplicated`);
        ids.add(m.id);
        if (!/^[\w.-]+\/[\w.-]+$/.test(m.repo ?? ''))
            errors.push(`${where}.repo must look like owner/name`);
        if (!Array.isArray(m.tasks) || m.tasks.length === 0 || m.tasks.some(t => !MODEL_TASKS.includes(t)))
            errors.push(`${where}.tasks must list known tasks`);
        if (!['pipeline', 'vlm', 'janus'].includes(m.runtime))
            errors.push(`${where}.runtime is invalid`);
        if (m.runtime === 'pipeline' && !m.pipelineTask)
            errors.push(`${where}.pipelineTask is required for pipeline models`);
        if (!(m.sizeMB > 0))
            errors.push(`${where}.sizeMB must be positive`);
        if (!m.license)
            errors.push(`${where}.license is required`);
    });
    const accepts = (task) => (id) => {
        const model = c.models.find(m => m.id === id);
        if (!model)
            return `references unknown model "${id}"`;
        return model.tasks.includes(task) ? undefined : `"${id}" does not support ${task}`;
    };
    for (const platform of ['browser', 'node']) {
        for (const task of MODEL_TASKS) {
            const lineup = c.tiers?.[platform]?.[task];
            if (!lineup) {
                errors.push(`tasks.tiers.${platform}.${task} is missing`);
                continue;
            }
            errors.push(...validateLineup(lineup, `tasks.tiers.${platform}.${task}`, accepts(task), false));
            for (const [family, familyLineup] of Object.entries(c.families?.[platform]?.[task] ?? {})) {
                errors.push(...validateLineup(familyLineup, `tasks.families.${platform}.${task}.${family}`, accepts(task), false));
            }
        }
    }
    return errors;
}
//# sourceMappingURL=TaskCatalog.js.map