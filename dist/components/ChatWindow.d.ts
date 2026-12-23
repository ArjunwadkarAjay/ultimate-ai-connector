import { type ReactNode } from 'react';
import { type ChatOptions } from '../hooks.js';
import { type ChatControlsProps, type ChatSettings } from './ChatControls.js';
export interface ChatWindowProps extends ChatOptions {
    className?: string;
    placeholder?: string;
    /** Show the status pill above the messages (default true). */
    status?: boolean;
    /** Render a message's text yourself. Default: Markdown for replies, plain text for your messages. */
    renderContent?: (content: string, role: 'user' | 'assistant') => ReactNode;
    /** Render replies as Markdown (default true; ignored when `renderContent` is given). */
    markdown?: boolean;
    /** Extra controls in the header (e.g. a button that opens a SourcePicker). */
    header?: ReactNode;
    /**
     * The model picker, effort, speed, options and context meter under the input (default true); pass
     * an object to set ChatControls' props, or false to hide them.
     */
    controls?: boolean | Partial<Omit<ChatControlsProps, 'value' | 'onChange'>>;
    /** Starting effort, speed, creativity and reply length, used when the engine has no settings yet (shared with useAISettings and <AISettingsPanel>). */
    defaultSettings?: ChatSettings;
    /** Shown on the empty chat: a title, a line under it, and prompts to start with. */
    empty?: {
        title?: ReactNode;
        body?: ReactNode;
        suggestions?: string[];
    };
}
/**
 * A complete chat: messages (Markdown, copy), streaming replies, stop and new chat, with the model and
 * reply controls under the input. It always asks before downloading a model (downloadPolicy 'ask')
 * unless you pass another `downloadPolicy`.
 */
export declare function ChatWindow({ className, placeholder, status, renderContent, markdown, header, controls, defaultSettings, empty, ...options }: ChatWindowProps): import("react").JSX.Element;
