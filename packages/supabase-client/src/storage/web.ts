import type { StorageAdapter } from '../client'

/**
 * Web storage adapter using localStorage.
 * Falls back to in-memory storage for Safari private mode.
 */
export function createWebStorageAdapter(): StorageAdapter | undefined {
  // Check if localStorage is available and works
  try {
    const test = '__supabase_storage_test__'
    localStorage.setItem(test, test)
    localStorage.removeItem(test)
    // localStorage works, use default (undefined tells Supabase to use localStorage)
    return undefined
  } catch {
    // localStorage blocked (e.g., Safari private mode), use memory storage
    const memoryStorage: Record<string, string> = {}
    return {
      getItem: (key: string) => memoryStorage[key] || null,
      setItem: (key: string, value: string) => {
        memoryStorage[key] = value
      },
      removeItem: (key: string) => {
        delete memoryStorage[key]
      },
    }
  }
}

/**
 * In-memory storage adapter for testing or environments without localStorage.
 */
export function createMemoryStorageAdapter(): StorageAdapter {
  const memoryStorage: Record<string, string> = {}
  return {
    getItem: (key: string) => memoryStorage[key] || null,
    setItem: (key: string, value: string) => {
      memoryStorage[key] = value
    },
    removeItem: (key: string) => {
      delete memoryStorage[key]
    },
  }
}
