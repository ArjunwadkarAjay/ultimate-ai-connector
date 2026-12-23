import { type ApiProvider } from '@ultimate-ai-connector/core';
export interface ApiKeyFormProps {
    className?: string;
    /** Providers to offer. Default: every supported provider. */
    providers?: ApiProvider[];
    defaultProvider?: ApiProvider;
    /** Send a one-token request after connecting, so a wrong key shows up now (default true). */
    test?: boolean;
    /**
     * Offer to keep the key in this site's localStorage (default false). Only enable this when your
     * site has no third-party scripts that could read it.
     */
    allowRemember?: boolean;
    onConnected?: () => void;
    /** Suggest the provider's models in the model field once a key is entered (default true). */
    suggestModels?: boolean;
}
/** "Bring your own key": provider, key, optional model and server URL; switches the engine to it. */
export declare function ApiKeyForm({ className, providers, defaultProvider, test, allowRemember, onConnected, suggestModels }: ApiKeyFormProps): import("react").JSX.Element;
