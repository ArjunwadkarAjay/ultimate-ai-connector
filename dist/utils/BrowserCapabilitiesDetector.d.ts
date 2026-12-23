import { AbstractCapabilitiesDetector, BrowserInfo, DeviceProfile } from './AbstractCapabilitiesDetector.js';
/** Memory assumed when `navigator.deviceMemory` is hidden (Safari, Firefox). Conservative on purpose. */
export declare const ASSUMED_MEMORY_GB = 4;
/** Per-tab memory a page can realistically use before the browser kills it. */
export declare const TAB_MEMORY_LIMIT_GB: Record<'desktop' | 'android' | 'ios', number>;
export interface BrowserDetectorOptions {
    /** The global scope to read from (window, a worker scope, or a stub in tests). Default: globalThis. */
    scope?: any;
    /** Also request WebGL renderer info to identify the GPU precisely. Default true. */
    probeWebGL?: boolean;
    /** Max time to wait for each async browser API. Default 1500ms. */
    timeoutMs?: number;
}
/**
 * Collects every hardware signal a browser exposes, so the router can choose a model that will
 * actually load and run well. Works in windows and workers; every probe fails soft.
 */
export declare class BrowserCapabilitiesDetector extends AbstractCapabilitiesDetector {
    private readonly scope;
    private readonly probeWebGL;
    private readonly timeoutMs;
    constructor(options?: BrowserDetectorOptions);
    private get nav();
    getProfile(): Promise<DeviceProfile>;
    detectBrowser(): Promise<BrowserInfo>;
    private detectWebGPU;
    /** WebGL's unmasked renderer usually names the exact GPU even when WebGPU adapter info is blank. */
    private detectWebGLRenderer;
    private detectStorage;
    private detectNetwork;
    private detectPower;
    canRunWebGPU(): Promise<boolean>;
    getRecommendedThreadCount(): number;
    hasSufficientMemory(requiredGB: number): Promise<boolean>;
    private checkWasmSIMD;
    private checkWasmMemory64;
    private validateWasm;
    private withTimeout;
}
