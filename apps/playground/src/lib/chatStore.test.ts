import { describe, expect, it } from 'vitest';
import { newestFirst, titleOf, type SavedChat } from './chatStore';

describe('chat store helpers', () => {
  it('names a chat after the first thing the user said', () => {
    expect(titleOf([{ role: 'system', content: 'x' }, { role: 'user', content: '  Hello   there  ' }])).toBe('Hello there');
  });
  it('shortens long titles and falls back when there is no user message', () => {
    expect(titleOf([{ role: 'user', content: 'a'.repeat(80) }])).toHaveLength(48);
    expect(titleOf([])).toBe('New chat');
  });
  it('lists the newest chat first', () => {
    const chat = (id: string, updatedAt: number): SavedChat => ({ id, title: id, connection: 'device', createdAt: 0, updatedAt, messages: [] });
    expect(newestFirst([chat('a', 1), chat('c', 3), chat('b', 2)]).map(c => c.id)).toEqual(['c', 'b', 'a']);
  });
});
