import type { Engine, InitializeOptions } from '../engine.js';
import type { AISource } from './types.js';
type SourceOptions = InitializeOptions & {
    family?: string;
    fallback?: Array<Engine | 'device'>;
};
/**
 * The engine options that select `source`, layered over `base` (the engine's constructor options) so
 * settings such as `appName` or `onPermissionRequest` carry over. An explicit choice turns off the
 * fallback chain unless `fallback` is given.
 */
export declare function sourceToOptions(source: AISource, base?: SourceOptions): SourceOptions;
/** The source that engine options select (for engines set up with `forceEngine`). */
export declare function sourceFromOptions(options: SourceOptions, engine?: Engine): AISource;
/** A short label for a source, e.g. for a status line: "On this device", "OpenAI key", "OpenRouter account". */
export declare function describeSource(source: AISource): string;
export {};
