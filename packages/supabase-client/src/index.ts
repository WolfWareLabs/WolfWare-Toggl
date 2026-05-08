// Client factory
export { createSupabaseClient, type StorageAdapter, type CreateSupabaseClientOptions, type SupabaseClient } from './client'

// Storage adapters
export { createWebStorageAdapter, createMemoryStorageAdapter } from './storage/web'
export { createNativeStorageAdapter } from './storage/native'
