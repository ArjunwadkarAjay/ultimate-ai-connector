import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WorkerMessenger } from '../../src/utils/WorkerMessenger.js';

describe('WorkerMessenger', () => {
    let mockWorker: any;
    let messenger: WorkerMessenger;

    beforeEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
        mockWorker = {
            postMessage: vi.fn(),
            terminate: vi.fn(),
            onmessage: null,
            onerror: null,
            onmessageerror: null
        };
        messenger = new WorkerMessenger(mockWorker as Worker);
    });

    it('should send request and resolve on success', async () => {
        const promise = messenger.sendRequest('TEST', { foo: 'bar' });
        
        // Find the ID from the call
        const call = mockWorker.postMessage.mock.calls[0][0];
        const id = call.id;

        // Simulate worker response
        mockWorker.onmessage({ data: { type: 'SUCCESS', id, payload: 'result' } });

        const result = await promise;
        expect(result).toBe('result');
    });

    it('should send request and reject on error', async () => {
        const promise = messenger.sendRequest('TEST', {});
        const id = mockWorker.postMessage.mock.calls[0][0].id;

        mockWorker.onmessage({ data: { type: 'ERROR', id, error: 'failed' } });

        await expect(promise).rejects.toThrow('failed');
    });

    it('should handle progress updates', async () => {
        const onProgress = vi.fn();
        const promise = messenger.sendRequest('TEST', {}, onProgress);
        const id = mockWorker.postMessage.mock.calls[0][0].id;

        mockWorker.onmessage({ data: { type: 'PROGRESS', id, payload: { progress: 0.5, text: 'loading' } } });
        mockWorker.onmessage({ data: { type: 'SUCCESS', id, payload: 'done' } });

        await promise;
        expect(onProgress).toHaveBeenCalledWith({ progress: 0.5, text: 'loading' });
    });

    it('should handle worker errors (crashes)', async () => {
        const promise = messenger.sendRequest('TEST', {});
        
        // Simulate worker error
        mockWorker.onerror(new ErrorEvent('error', { message: 'worker crash' }));

        await expect(promise).rejects.toThrow('Worker crashed');
    });

    it('should handle streaming success', async () => {
        const stream = messenger.generateStream('hello', {});
        const iterator = stream[Symbol.asyncIterator]();
        const nextPromise = iterator.next(); // Start execution to trigger postMessage

        const id = mockWorker.postMessage.mock.calls[0][0].id;

        // Simulate tokens
        setTimeout(() => {
            mockWorker.onmessage({ data: { type: 'STREAM_TOKEN', id, payload: { token: 'A' } } });
            mockWorker.onmessage({ data: { type: 'STREAM_TOKEN', id, payload: { token: 'B' } } });
            mockWorker.onmessage({ data: { type: 'STREAM_END', id } });
        }, 10);

        const tokens = [];
        tokens.push((await nextPromise).value); // Get first token 'A'
        
        for await (const token of { [Symbol.asyncIterator]: () => iterator }) {
            tokens.push(token);
        }

        expect(tokens).toEqual(['A', 'B']);
    });

    it('should handle streaming error', async () => {
        const stream = messenger.generateStream('hello', {});

        // We need to start consuming to trigger postMessage, but it's immediate
        // in the generator's try block before the first yield. So postMessage
        // is called synchronously when we call the first .next().
        const errorPromise = expect(async () => {
            for await (const _ of stream) {
                // Should throw before or after first iteration
            }
        }).rejects.toThrow('stream failed');

        // postMessage was called synchronously during the first .next() inside for-await
        const id = mockWorker.postMessage.mock.calls[0][0].id;

        // Simulate an error from the worker
        mockWorker.onmessage({ data: { type: 'STREAM_ERROR', id, error: 'stream failed' } });

        await errorPromise;
    });

    it('should handle streaming abort', async () => {
        const controller = new AbortController();
        const stream = messenger.generateStream('hello', { signal: controller.signal });
        
        controller.abort();

        await expect(async () => {
            for await (const _ of stream) {}
        }).rejects.toThrow('Operation aborted');
    });

    it('should terminate worker', () => {
        messenger.terminate();
        expect(mockWorker.terminate).toHaveBeenCalled();
        expect(messenger.hasWorker()).toBe(false);
    });

    it('should generate UUIDs', () => {
        const id1 = messenger.getUUID();
        const id2 = messenger.getUUID();
        expect(id1).not.toBe(id2);
        expect(id1.length).toBeGreaterThan(10);
    });

    it('never sends functions to the worker, and reports the worker\'s token counts to onFinish', async () => {
        const onFinish = vi.fn();
        const stream = messenger.generateStream('hi', { maxTokens: 5, onFinish, onProgress: () => undefined, signal: new AbortController().signal });
        const next = stream.next();
        const call = mockWorker.postMessage.mock.calls[0][0];
        expect(call.payload.options).toEqual({ maxTokens: 5 });
        expect(() => structuredClone(call)).not.toThrow();
        mockWorker.onmessage({ data: { type: 'STREAM_TOKEN', id: call.id, payload: { token: 'yo' } } });
        mockWorker.onmessage({ data: { type: 'STREAM_END', id: call.id, payload: { finish: { stopReason: 'end', usage: { inputTokens: 4, outputTokens: 1 } } } } });
        expect((await next).value).toBe('yo');
        expect((await stream.next()).done).toBe(true);
        expect(onFinish).toHaveBeenCalledWith({ stopReason: 'end', usage: { inputTokens: 4, outputTokens: 1 } });
    });
});
