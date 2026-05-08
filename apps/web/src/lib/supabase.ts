import { createSupabaseClient, createWebStorageAdapter } from '@galop/supabase-client'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables')
}

export const supabase = createSupabaseClient({
  url: supabaseUrl,
  anonKey: supabaseAnonKey,
  storage: createWebStorageAdapter(),
  detectSessionInUrl: false,
})

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          email: string
          first_name: string | null
          last_name: string | null
          role: 'admin' | 'user'
          timezone: string
          is_active: boolean
          deleted_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          email: string
          first_name?: string | null
          last_name?: string | null
          role?: 'admin' | 'user'
          timezone?: string
          is_active?: boolean
          deleted_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          email?: string
          first_name?: string | null
          last_name?: string | null
          role?: 'admin' | 'user'
          timezone?: string
          is_active?: boolean
          deleted_at?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      departments: {
        Row: {
          id: string
          name: string
          is_active: boolean
          deleted_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          is_active?: boolean
          deleted_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          is_active?: boolean
          deleted_at?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      time_entries: {
        Row: {
          id: string
          user_id: string
          department_id: string | null
          fallback_work_label: string | null
          description: string
          start_at: string
          end_at: string | null
          allow_overlap: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          department_id?: string | null
          fallback_work_label?: string | null
          description: string
          start_at: string
          end_at?: string | null
          allow_overlap?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          department_id?: string | null
          fallback_work_label?: string | null
          description?: string
          start_at?: string
          end_at?: string | null
          allow_overlap?: boolean
          created_at?: string
          updated_at?: string
        }
      }
    }
  }
}
