import { AbstractCapabilitiesDetector, DeviceProfile, ModelTask, RuntimePlatform, TaskSupport, UnsupportedTask } from './deps.js';
import { TaskEngineOptions } from './TaskEngine.js';
import { SpeechToText } from './engines/SpeechToText.js';
import { TextToSpeech } from './engines/TextToSpeech.js';
import { Embeddings } from './engines/Embeddings.js';
import { ImageCaptioner, ImageClassifier, ObjectDetector } from './engines/ImageTasks.js';
import { VisionChat } from './engines/VisionChat.js';
import { ImageUpscaler } from './engines/ImageUpscaler.js';
import { VideoToText } from './engines/VideoToText.js';
import { ImageGenerator, ImageGeneratorOptions } from './engines/ImageGenerator.js';
export * from './TaskEngine.js';
export * from './audio.js';
export * from './images.js';
export { loadTransformers, detectProfile, progressReporter } from './runtime.js';
export type { TransformersLoader, TransformersModule } from './runtime.js';
export * from './engines/SpeechToText.js';
export * from './engines/TextToSpeech.js';
export * from './engines/Embeddings.js';
export * from './engines/ImageTasks.js';
export * from './engines/VisionChat.js';
export * from './engines/ImageUpscaler.js';
export * from './engines/VideoToText.js';
export * from './engines/ImageGenerator.js';
export interface TaskEngineMap {
    'speech-to-text': SpeechToText;
    'text-to-speech': TextToSpeech;
    embeddings: Embeddings;
    'image-to-text': ImageCaptioner;
    'image-text-to-text': VisionChat;
    'image-classification': ImageClassifier;
    'object-detection': ObjectDetector;
    'image-upscale': ImageUpscaler;
    'text-to-image': ImageGenerator;
    'video-to-text': VideoToText;
}
/** Create the engine for a task. Call `initialize()` on it before use. */
export declare function createTaskEngine<T extends ModelTask>(task: T, options?: T extends 'text-to-image' ? ImageGeneratorOptions : TaskEngineOptions): TaskEngineMap[T];
/** Which tasks this device supports and with which model; nothing is downloaded. */
export declare function getTaskSupport(options?: {
    capabilitiesDetector?: AbstractCapabilitiesDetector;
    platform?: RuntimePlatform;
    profileOverrides?: Partial<DeviceProfile>;
}): Promise<Record<ModelTask | UnsupportedTask, TaskSupport>>;
