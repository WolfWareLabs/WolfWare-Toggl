import { createSupabaseClient, createNativeStorageAdapter } from '@galop/supabase-client'
import * as SecureStore from 'expo-secure-store'

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Please set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in your .env file.')
}

// Create native storage adapter using expo-secure-store
// This persists sessions in iOS Keychain / Android Keystore
const nativeStorage = createNativeStorageAdapter(SecureStore)

export const supabase = createSupabaseClient({
  url: supabaseUrl,
  anonKey: supabaseAnonKey,
  storage: nativeStorage,
  detectSessionInUrl: false, // Deep linking not configured yet
})
