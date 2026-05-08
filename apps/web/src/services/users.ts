import { supabase } from '@/lib/supabase'
import type { Profile } from '@/types'

export interface InviteAdminInput {
  email: string
  first_name: string
  last_name: string
}

export interface CreateUserInput {
  email: string
  first_name: string
  last_name: string
  password: string
  department_ids: string[]
  timezone?: string
}

export interface UpdateUserNameInput {
  first_name: string
  last_name: string
}

async function callEdgeFunction<T = unknown>(
  fn: string,
  body: Record<string, unknown>
): Promise<{ data: T | null; error: string | null }> {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session?.access_token) {
    return { data: null, error: 'Not authenticated' }
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/${fn}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY || '',
      },
      body: JSON.stringify(body),
    })

    let payload: Record<string, unknown> | null = null
    try {
      payload = (await response.json()) as Record<string, unknown>
    } catch {
      // ignore parse errors; will fall through to status-based error below
    }

    if (!response.ok) {
      const errMessage =
        (payload?.error as string) ||
        (payload?.details as string) ||
        `Request failed with status ${response.status}`
      return { data: null, error: errMessage }
    }
    return { data: (payload as T) ?? null, error: null }
  } catch (err) {
    return { data: null, error: err instanceof Error ? err.message : 'Request failed' }
  }
}

export const usersService = {
  async getAll(activeOnly = true): Promise<{ data: Profile[]; error: string | null }> {
    let query = supabase
      .from('profiles')
      .select('*')
      .eq('role', 'user')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })

    if (activeOnly) {
      query = query.eq('is_active', true)
    }

    const { data, error } = await query

    if (error) {
      return { data: [], error: error.message }
    }

    return { data: (data || []) as Profile[], error: null }
  },

  async getAllAdmins(activeOnly = true): Promise<{ data: Profile[]; error: string | null }> {
    let query = supabase
      .from('profiles')
      .select('*')
      .eq('role', 'admin')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })

    if (activeOnly) {
      query = query.eq('is_active', true)
    }

    const { data, error } = await query

    if (error) {
      return { data: [], error: error.message }
    }

    return { data: (data || []) as Profile[], error: null }
  },

  async getById(id: string): Promise<{ data: Profile | null; error: string | null }> {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', id)
      .single()

    if (error) {
      return { data: null, error: error.message }
    }

    return { data: data as Profile, error: null }
  },

  async inviteAdmin(user: InviteAdminInput): Promise<{ error: string | null }> {
    const { error } = await callEdgeFunction('invite-user', { ...user })
    return { error }
  },

  async createUser(user: CreateUserInput): Promise<{ error: string | null }> {
    const { error } = await callEdgeFunction('create-user', { ...user })
    return { error }
  },

  async suspendUser(id: string): Promise<{ error: string | null }> {
    const { error } = await callEdgeFunction('deactivate-user', {
      userId: id,
      action: 'suspend',
    })
    return { error }
  },

  async reactivateUser(id: string): Promise<{ error: string | null }> {
    const { error } = await callEdgeFunction('reactivate-user', { userId: id })
    return { error }
  },

  async updateUserName(id: string, updates: UpdateUserNameInput): Promise<{ data: Profile | null; error: string | null }> {
    const { data, error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', id)
      .select()
      .single()

    if (error) {
      return { data: null, error: error.message }
    }

    return { data: data as Profile, error: null }
  },

  async softDelete(id: string): Promise<void> {
    const { error } = await callEdgeFunction('deactivate-user', {
      userId: id,
      action: 'delete',
    })
    if (error) {
      throw new Error(error)
    }
  },

  async getDepartmentIds(userId: string): Promise<{ data: string[]; error: string | null }> {
    const { data, error } = await supabase
      .from('user_departments')
      .select('department_id')
      .eq('user_id', userId)

    if (error) return { data: [], error: error.message }
    return { data: (data || []).map((row) => row.department_id as string), error: null }
  },

  async setDepartmentIds(userId: string, departmentIds: string[]): Promise<{ error: string | null }> {
    const { data: existing, error: existingError } = await supabase
      .from('user_departments')
      .select('department_id')
      .eq('user_id', userId)

    if (existingError) return { error: existingError.message }

    const existingIds = new Set((existing || []).map((row) => row.department_id as string))
    const desiredIds = new Set(departmentIds)
    const toAdd = [...desiredIds].filter((id) => !existingIds.has(id))
    const toRemove = [...existingIds].filter((id) => !desiredIds.has(id))

    if (toAdd.length > 0) {
      const { error: addError } = await supabase
        .from('user_departments')
        .insert(toAdd.map((department_id) => ({ user_id: userId, department_id })))
      if (addError) return { error: addError.message }
    }

    if (toRemove.length > 0) {
      const { error: removeError } = await supabase
        .from('user_departments')
        .delete()
        .eq('user_id', userId)
        .in('department_id', toRemove)
      if (removeError) return { error: removeError.message }
    }

    return { error: null }
  },

  async getPendingInvites(): Promise<{ data: Array<{ email: string; first_name: string; last_name: string; expires_at: string; created_at: string }>; error: string | null }> {
    const { data, error } = await supabase
      .from('user_invites')
      .select('email, first_name, last_name, expires_at, created_at')
      .is('accepted_at', null)
      .order('created_at', { ascending: false })

    if (error) {
      return { data: [], error: error.message }
    }

    return { data: data || [], error: null }
  },

  async cancelInvite(email: string): Promise<{ error: string | null }> {
    const { error } = await supabase
      .from('user_invites')
      .update({ accepted_at: new Date().toISOString() })
      .eq('email', email)
      .is('accepted_at', null)

    if (error) {
      return { error: error.message }
    }

    return { error: null }
  },

  async resendInvite(email: string): Promise<{ error: string | null }> {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) {
        return { error: 'Not authenticated' }
      }

      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
      // Use raw fetch with explicit Authorization header
      const response = await fetch(`${supabaseUrl}/functions/v1/invite-user`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
          'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY || '',
        },
        body: JSON.stringify({ email, resend: true }),
      })

      const data = await response.json()

      if (!response.ok) {
        return { error: data.error || `Request failed with status ${response.status}` }
      }

      if (data.error) {
        return { error: data.error }
      }

      return { error: null }
    } catch (error) {
      return { error: 'Failed to resend invite' }
    }
  },
}
