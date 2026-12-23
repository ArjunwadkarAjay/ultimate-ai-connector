import type { GenerateOptions } from '../engine.js';
/** An ACP text content block (the only kind ultimate-ai-connector's text API sends). */
export interface AcpTextBlock {
    type: 'text';
    text: string;
}
/**
 * Turn ultimate-ai-connector's stateless chat call (system prompt + prior messages + new text) into ACP prompt
 * blocks. ACP has no roles inside a prompt: the agent keeps history per session. So the system
 * prompt and earlier turns are given as labelled context, followed by the new message.
 */
export declare function promptBlocks(text: string, options?: Pick<GenerateOptions, 'systemPrompt' | 'messages'>): AcpTextBlock[];
