import { supabase } from '@/lib/supabase'
import type { Department } from '@/types'

export interface CreateDepartmentInput {
  name: string
}

export interface UpdateDepartmentInput {
  name?: string
  is_active?: boolean
}

export const departmentsService = {
  async getAll(activeOnly = true): Promise<{ data: Department[]; error: string | null }> {
    let query = supabase
      .from('departments')
      .select('*')
      .order('name', { ascending: true })

    if (activeOnly) {
      query = query.eq('is_active', true)
    }

    const { data, error } = await query

    if (error) {
      return { data: [], error: error.message }
    }

    return { data: (data || []) as Department[], error: null }
  },

  async getById(id: string): Promise<{ data: Department | null; error: string | null }> {
    const { data, error } = await supabase
      .from('departments')
      .select('*')
      .eq('id', id)
      .single()

    if (error) {
      return { data: null, error: error.message }
    }

    return { data: data as Department, error: null }
  },

  async create(department: CreateDepartmentInput): Promise<{ data: Department | null; error: string | null }> {
    const { data: { user }, error: userError } = await supabase.auth.getUser()
    if (userError || !user) {
      return { data: null, error: 'Not authenticated' }
    }

    const { data, error } = await supabase
      .from('departments')
      .insert({ ...department, created_by: user.id })
      .select()
      .single()

    if (error) {
      return { data: null, error: error.message }
    }

    return { data: data as Department, error: null }
  },

  async update(id: string, updates: UpdateDepartmentInput): Promise<{ data: Department | null; error: string | null }> {
    const { data, error } = await supabase
      .from('departments')
      .update(updates)
      .eq('id', id)
      .select()
      .single()

    if (error) {
      return { data: null, error: error.message }
    }

    return { data: data as Department, error: null }
  },

  async softDelete(id: string): Promise<{ error: string | null }> {
    const { error } = await supabase
      .from('departments')
      .update({ is_active: false, deleted_at: new Date().toISOString() })
      .eq('id', id)

    if (error) {
      return { error: error.message }
    }

    return { error: null }
  },
}
