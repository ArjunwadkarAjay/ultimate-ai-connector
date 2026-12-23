export class EnvironmentDetector {
    static detect() {
        // Check for Node.js
        if (typeof globalThis.process !== 'undefined' &&
            globalThis.process.versions &&
            globalThis.process.versions.node) {
            return 'node';
        }
        // Check for Web Worker
        if (typeof globalThis.WorkerGlobalScope !== 'undefined' &&
            self instanceof globalThis.WorkerGlobalScope) {
            return 'worker';
        }
        // Default to browser
        return 'browser';
    }
    static isBrowser() {
        return this.detect() === 'browser';
    }
    static isNode() {
        return this.detect() === 'node';
    }
}
//# sourceMappingURL=EnvironmentDetector.js.map