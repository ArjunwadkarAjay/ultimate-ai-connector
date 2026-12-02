import { describe, it, expect, vi, afterEach } from 'vitest';
import { EnvironmentDetector } from '../../src/utils/EnvironmentDetector.js';

describe('EnvironmentDetector', () => {
    afterEach(() => {
        // Restore globals after each test
        vi.unstubAllGlobals();
    });

    it('should detect node environment', () => {
        // Mock Node.js environment
        vi.stubGlobal('process', {
            versions: {
                node: '20.0.0'
            }
        });

        expect(EnvironmentDetector.detect()).toBe('node');
        expect(EnvironmentDetector.isNode()).toBe(true);
        expect(EnvironmentDetector.isBrowser()).toBe(false);
    });

    it('should detect worker environment', () => {
        // Mock Worker environment
        vi.stubGlobal('process', undefined);
        const MockWorkerGlobalScope = class {};
        vi.stubGlobal('WorkerGlobalScope', MockWorkerGlobalScope);
        vi.stubGlobal('self', new MockWorkerGlobalScope());

        expect(EnvironmentDetector.detect()).toBe('worker');
        expect(EnvironmentDetector.isNode()).toBe(false);
        expect(EnvironmentDetector.isBrowser()).toBe(false);
    });

    it('should detect browser environment by default', () => {
        // Mock Browser environment
        vi.stubGlobal('process', undefined);
        vi.stubGlobal('WorkerGlobalScope', undefined);

        expect(EnvironmentDetector.detect()).toBe('browser');
        expect(EnvironmentDetector.isBrowser()).toBe(true);
        expect(EnvironmentDetector.isNode()).toBe(false);
    });

    it('should handle partially defined process (non-critical path)', () => {
        // Mock partially defined process
        vi.stubGlobal('process', {});
        expect(EnvironmentDetector.detect()).toBe('browser');

        vi.stubGlobal('process', { versions: {} });
        expect(EnvironmentDetector.detect()).toBe('browser');
    });

    it('should handle partially defined worker globals (non-critical path)', () => {
        vi.stubGlobal('process', undefined);
        vi.stubGlobal('WorkerGlobalScope', class {});
        // self is not an instance of WorkerGlobalScope
        vi.stubGlobal('self', {});

        expect(EnvironmentDetector.detect()).toBe('browser');
    });
});
