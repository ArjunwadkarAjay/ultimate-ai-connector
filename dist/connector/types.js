/** The user (or `onDownloadRequest`) declined a model download. */
export class DownloadDeclinedError extends Error {
    request;
    code = 'download-declined';
    constructor(request) {
        super(`Download of ${request.modelName} (${request.downloadMB} MB) was declined.`);
        this.request = request;
        this.name = 'DownloadDeclinedError';
    }
}
/** downloadPolicy 'never' and the model is not on this device. */
export class DownloadNotAllowedError extends Error {
    request;
    code = 'download-not-allowed';
    constructor(request) {
        super(`${request.modelName} is not on this device and downloads are turned off (downloadPolicy 'never').`);
        this.request = request;
        this.name = 'DownloadNotAllowedError';
    }
}
export const KEY_PROVIDERS = ['openai', 'anthropic', 'gemini', 'grok', 'openai-compatible', 'anthropic-compatible', 'openai-responses'];
//# sourceMappingURL=types.js.map