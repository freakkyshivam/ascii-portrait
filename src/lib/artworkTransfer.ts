import { BinaryArtworkData } from '../types';

const DB_NAME = 'binary-portrait-db';
const DB_VERSION = 1;
const STORE_NAME = 'artworks';
const CHANNEL_NAME = 'binary-portrait-viewer';
const MAX_STORED_ARTWORKS = 5;

interface StoredArtworkRecord {
  id: string;
  createdAt: number;
  artwork: BinaryArtworkData;
}

type ChannelMessage =
  | { type: 'REQUEST_ARTWORK'; id: string }
  | { type: 'ARTWORK_DATA'; id: string; artwork: BinaryArtworkData };

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.objectStoreNames.contains(STORE_NAME)
          ? request.transaction!.objectStore(STORE_NAME)
          : db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        if (!store.indexNames.contains('createdAt')) {
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
  });
}

async function pruneOldArtworks(db: IDBDatabase): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('createdAt');
      const req = index.getAllKeys();
      req.onsuccess = () => {
        const keys = req.result;
        if (keys.length > MAX_STORED_ARTWORKS) {
          const toDelete = keys.slice(0, keys.length - MAX_STORED_ARTWORKS);
          for (const key of toDelete) {
            store.delete(key);
          }
        }
        resolve();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveArtworkForViewer(artwork: BinaryArtworkData): Promise<void> {
  try {
    const db = await openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const record: StoredArtworkRecord = {
          id: artwork.id,
          createdAt: Date.now(),
          artwork,
        };
        store.put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to persist artwork.'));
      });
      await pruneOldArtworks(db);
    } finally {
      db.close();
    }
  } catch {
    // BroadcastChannel fallback remains active if IndexedDB is restricted
  }
}

export async function loadArtworkFromStorage(id: string): Promise<BinaryArtworkData | null> {
  try {
    const db = await openDatabase();
    try {
      return await new Promise<BinaryArtworkData | null>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(id);
        req.onsuccess = () => {
          const record = req.result as StoredArtworkRecord | undefined;
          resolve(record?.artwork ?? null);
        };
        req.onerror = () => resolve(null);
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

/**
 * Registers a BroadcastChannel listener in the generator tab so newly opened
 * viewer tabs can receive the live BinaryArtworkData immediately.
 */
export function registerArtworkBroadcaster(
  getCurrentArtwork: () => BinaryArtworkData | null,
): () => void {
  if (typeof BroadcastChannel === 'undefined') {
    return () => {};
  }

  const channel = new BroadcastChannel(CHANNEL_NAME);
  const handleMessage = (event: MessageEvent<ChannelMessage>) => {
    const msg = event.data;
    if (msg?.type === 'REQUEST_ARTWORK') {
      const current = getCurrentArtwork();
      if (current && current.id === msg.id) {
        channel.postMessage({
          type: 'ARTWORK_DATA',
          id: msg.id,
          artwork: current,
        } satisfies ChannelMessage);
      }
    }
  };

  channel.addEventListener('message', handleMessage);
  return () => {
    channel.removeEventListener('message', handleMessage);
    channel.close();
  };
}

/**
 * Loads BinaryArtworkData in the separate viewer tab, checking both
 * BroadcastChannel (instant memory handoff) and IndexedDB (refresh persistence).
 */
export async function loadArtworkForViewer(id: string): Promise<BinaryArtworkData | null> {
  const fromChannel = new Promise<BinaryArtworkData | null>((resolve) => {
    if (typeof BroadcastChannel === 'undefined') {
      resolve(null);
      return;
    }

    const channel = new BroadcastChannel(CHANNEL_NAME);
    const timeout = window.setTimeout(() => {
      cleanup();
      resolve(null);
    }, 350);

    const onMessage = (event: MessageEvent<ChannelMessage>) => {
      const msg = event.data;
      if (msg?.type === 'ARTWORK_DATA' && msg.id === id) {
        cleanup();
        resolve(msg.artwork);
      }
    };

    const cleanup = () => {
      window.clearTimeout(timeout);
      channel.removeEventListener('message', onMessage);
      channel.close();
    };

    channel.addEventListener('message', onMessage);
    channel.postMessage({ type: 'REQUEST_ARTWORK', id } satisfies ChannelMessage);
  });

  const channelResult = await fromChannel;
  if (channelResult) {
    return channelResult;
  }

  return loadArtworkFromStorage(id);
}

export function buildArtworkViewerUrl(id: string): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('view', 'artwork');
  url.searchParams.set('id', id);
  return url.toString();
}
