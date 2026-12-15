/**
 * Saved chats of the playground, kept in this browser's IndexedDB (never uploaded).
 * One record per conversation; it is rewritten as the conversation grows.
 */
export type ChatRole = 'user' | 'ai' | 'system';
export interface StoredMessage { role: ChatRole; content: string; info?: string; parsedContent?: string }
export interface SavedChat {
  id: string;
  title: string;
  /** How the chat was connected (device, http-api, account, acp) and which model answered, for display. */
  connection: string;
  model?: string;
  createdAt: number;
  updatedAt: number;
  messages: StoredMessage[];
}

const DB_NAME = 'uac-playground';
const STORE = 'chats';

/** The first thing the user said, shortened, as the chat's name. */
export function titleOf(messages: StoredMessage[], fallback = 'New chat'): string {
  const first = messages.find(m => m.role === 'user' && m.content.trim());
  if (!first) return fallback;
  const text = first.content.trim().replace(/\s+/g, ' ');
  return text.length > 48 ? `${text.slice(0, 47)}…` : text;
}

/** Newest first. */
export const newestFirst = (chats: SavedChat[]) => [...chats].sort((a, b) => b.updatedAt - a.updatedAt);

const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);
export const newChatId = newId;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB is not available'));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open the chat database'));
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error ?? new Error('Chat database error'));
      tx.onabort = () => reject(tx.error ?? new Error('Chat database error'));
    });
  } finally {
    db.close();
  }
}

export async function listChats(): Promise<SavedChat[]> {
  return newestFirst(((await run<SavedChat[]>('readonly', s => s.getAll())) ?? []));
}
export const getChat = (id: string) => run<SavedChat>('readonly', s => s.get(id));
/** Saved only if the user allowed "Saved chats" in the privacy notice; returns whether it was saved. */
export async function saveChat(chat: SavedChat, allowed: () => boolean = () => true): Promise<boolean> {
  if (!allowed()) return false;
  await run('readwrite', s => { s.put(chat); });
  return true;
}
export async function deleteChat(id: string): Promise<void> { await run('readwrite', s => { s.delete(id); }); }
export async function clearChats(): Promise<void> { await run('readwrite', s => { s.clear(); }); }
