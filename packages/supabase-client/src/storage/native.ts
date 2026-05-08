import type { StorageAdapter } from '../client'

/**
 * Native storage adapter for React Native using expo-secure-store.
 * 
 * This stores auth tokens in:
 * - iOS: Keychain (encrypted, persists across app restarts and updates)
 * - Android: Keystore (encrypted, persists across app restarts and updates)
 * 
 * Benefits:
 * - User stays logged in when reopening the app
 * - Tokens survive app updates
 * - Secure encryption at OS level
 * - Automatic cleanup on app uninstall
 */
export function createNativeStorageAdapter(SecureStore: {
  getItemAsync: (key: string) => Promise<string | null>
  setItemAsync: (key: string, value: string) => Promise<void>
  deleteItemAsync: (key: string) => Promise<void>
}): StorageAdapter {
  return {
    getItem: async (key: string): Promise<string | null> => {
      try {
        return await SecureStore.getItemAsync(key)
      } catch {
        // If secure store fails, return null (will trigger re-login)
        return null
      }
    },
    setItem: async (key: string, value: string): Promise<void> => {
      try {
        await SecureStore.setItemAsync(key, value)
      } catch {
        // Silently fail - worst case user will need to re-login
      }
    },
    removeItem: async (key: string): Promise<void> => {
      try {
        await SecureStore.deleteItemAsync(key)
      } catch {
        // Silently fail
      }
    },
  }
}
