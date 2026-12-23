import { TaskRouter } from './deps.js';
import { SpeechToText } from './engines/SpeechToText.js';
import { TextToSpeech } from './engines/TextToSpeech.js';
import { Embeddings } from './engines/Embeddings.js';
import { ImageCaptioner, ImageClassifier, ObjectDetector } from './engines/ImageTasks.js';
import { VisionChat } from './engines/VisionChat.js';
import { ImageUpscaler } from './engines/ImageUpscaler.js';
import { VideoToText } from './engines/VideoToText.js';
import { ImageGenerator } from './engines/ImageGenerator.js';
import { detectProfile } from './runtime.js';
export * from './TaskEngine.js';
export * from './audio.js';
export * from './images.js';
export { loadTransformers, detectProfile, progressReporter } from './runtime.js';
export * from './engines/SpeechToText.js';
export * from './engines/TextToSpeech.js';
export * from './engines/Embeddings.js';
export * from './engines/ImageTasks.js';
export * from './engines/VisionChat.js';
export * from './engines/ImageUpscaler.js';
export * from './engines/VideoToText.js';
export * from './engines/ImageGenerator.js';
/** Create the engine for a task. Call `initialize()` on it before use. */
export function createTaskEngine(task, options = {}) {
    const engines = {
        'speech-to-text': () => new SpeechToText(options),
        'text-to-speech': () => new TextToSpeech(options),
        embeddings: () => new Embeddings(options),
        'image-to-text': () => new ImageCaptioner(options),
        'image-text-to-text': () => new VisionChat(options),
        'image-classification': () => new ImageClassifier(options),
        'object-detection': () => new ObjectDetector(options),
        'image-upscale': () => new ImageUpscaler(options),
        'text-to-image': () => new ImageGenerator(options),
        'video-to-text': () => new VideoToText(options),
    };
    const create = engines[task];
    if (!create)
        throw new Error(`Unknown task "${task}"`);
    return create();
}
/** Which tasks this device supports and with which model; nothing is downloaded. */
export async function getTaskSupport(options = {}) {
    let profile;
    let platform;
    if (options.capabilitiesDetector) {
        profile = await options.capabilitiesDetector.getProfile();
        platform = options.platform ?? 'browser';
    }
    else {
        ({ profile, platform } = await detectProfile());
        platform = options.platform ?? platform;
    }
    if (options.profileOverrides)
        profile = { ...profile, ...options.profileOverrides, capabilities: { ...profile.capabilities, ...options.profileOverrides.capabilities } };
    return TaskRouter.getSupport(profile, { platform });
}
//# sourceMappingURL=index.js.map