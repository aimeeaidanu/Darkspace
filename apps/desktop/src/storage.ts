import type { Storage } from '@darkspace/core';

const STORE = 'cache';
const TIME_LIMIT = 2000;

/**
 * The cache in IndexedDB. Each call opens its own connection, because logging out wipes
 * the webview's data and would leave a long-lived one unusable.
 */
async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('darkspace', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

/**
 * IndexedDB can stall without reporting an error. Core treats a failure as "nothing
 * saved" and loads from Brightspace, so failing beats leaving the page on "Loading…".
 */
async function withTimeLimit<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Saved data did not respond')), TIME_LIMIT);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

export const storage: Storage = {
  get: (key) => withTimeLimit(run('readonly', (store) => store.get(key))),
  set: async (key, value) => void (await withTimeLimit(run('readwrite', (store) => store.put(value, key)))),
  clear: (prefix) =>
    withTimeLimit(
      run('readwrite', (store) =>
        prefix === undefined ? store.clear() : store.delete(IDBKeyRange.bound(prefix, `${prefix}\uffff`)),
      ),
    ),
};
