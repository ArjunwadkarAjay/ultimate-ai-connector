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
export function promptBlocks(text: string, options: Pick<GenerateOptions, 'systemPrompt' | 'messages'> = {}): AcpTextBlock[] {
    const blocks: AcpTextBlock[] = [];
    const history = (options.messages ?? []).filter(message => message.content.trim());
    const system = [options.systemPrompt, ...history.filter(m => m.role === 'system').map(m => m.content)].filter(Boolean).join('\n\n');
    if (system) blocks.push({ type: 'text', text: `Instructions:\n${system}` });
    const turns = history.filter(m => m.role !== 'system');
    if (turns.length) {
        const transcript = turns.map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`).join('\n\n');
        blocks.push({ type: 'text', text: `Conversation so far:\n${transcript}` });
    }
    blocks.push({ type: 'text', text: blocks.length ? `User: ${text}` : text });
    return blocks;
}
