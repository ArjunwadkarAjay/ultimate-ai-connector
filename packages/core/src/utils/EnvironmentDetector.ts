import { Environment } from '../engine.js';

export class EnvironmentDetector {
    static detect(): Environment {
        // Check for Node.js
        if (typeof (globalThis as any).process !== 'undefined' &&
            (globalThis as any).process.versions &&
            (globalThis as any).process.versions.node) {
            return 'node';
        }

        // Check for Web Worker
        if (typeof (globalThis as any).WorkerGlobalScope !== 'undefined' &&
            self instanceof (globalThis as any).WorkerGlobalScope) {
            return 'worker';
        }

        // Default to browser
        return 'browser';
    }

    static isBrowser(): boolean {
        return this.detect() === 'browser';
    }

    static isNode(): boolean {
        return this.detect() === 'node';
    }
}
