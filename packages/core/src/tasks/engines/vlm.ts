import type { TaskSelection } from '../deps.js';
import type { TransformersModule } from '../runtime.js';

/** Runs a transformers.js vision-language model (SmolVLM, Idefics3, …) with its chat template. */
export class VlmRunner {
    private processor: any = null;
    private model: any = null;

    async load(t: TransformersModule, repo: string, selection: TaskSelection, progress?: (event: any) => void): Promise<void> {
        const shared = { revision: selection.model.revision, ...(progress ? { progress_callback: progress } : {}) };
        const AutoModel = t.AutoModelForVision2Seq ?? t.AutoModelForImageTextToText;
        if (!t.AutoProcessor || !AutoModel) throw new Error('This transformers.js build has no vision-language model support');
        this.processor = await t.AutoProcessor.from_pretrained(repo, shared);
        this.model = await AutoModel.from_pretrained(repo, { ...shared, device: selection.device, dtype: selection.dtype });
    }

    async ask(images: any[], question: string, maxNewTokens = 128): Promise<string> {
        const messages = [{ role: 'user', content: [...images.map(() => ({ type: 'image' })), { type: 'text', text: question }] }];
        const prompt = this.processor.apply_chat_template(messages, { add_generation_prompt: true });
        const inputs = await this.processor(prompt, images);
        const output = await this.model.generate({ ...inputs, max_new_tokens: maxNewTokens, do_sample: false });
        const promptLength = inputs.input_ids.dims.at(-1);
        const generated = output.slice(null, [promptLength, null]);
        const [text] = this.processor.batch_decode(generated, { skip_special_tokens: true });
        return String(text ?? '').trim();
    }

    async dispose(): Promise<void> {
        await this.model?.dispose?.();
        this.model = null;
        this.processor = null;
    }
}
