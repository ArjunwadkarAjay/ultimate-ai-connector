import { Environment } from '../engine.js';
export declare class EnvironmentDetector {
    static detect(): Environment;
    static isBrowser(): boolean;
    static isNode(): boolean;
}
