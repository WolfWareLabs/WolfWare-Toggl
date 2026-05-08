import type { SupabaseClient } from '@supabase/supabase-js'
import type { TimeEntry } from '../types'

export interface CreateTimeEntryInput {
  description: string
  department_id?: string | null
  fallback_work_label?: string | null
  start_at: string
  end_at?: string | null
  allow_overlap?: boolean
  allow_future?: boolean
}

export interface UpdateTimeEntryInput {
  description?: string
  department_id?: string | null
  fallback_work_label?: string | null
  start_at?: string
  end_at?: string | null
  allow_overlap?: boolean
  allow_future?: boolean
}

export function createTimeEntriesService(supabase: SupabaseClient) {
  const service = {
    async create(entry: CreateTimeEntryInput): Promise<{ data: TimeEntry | null; error: string | null }> {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
          return { data: null, error: 'User not authenticated' }
        }

        // Validate future entries (skip when user explicitly allows future dates)
        if (!entry.allow_future) {
          const now = new Date()
          const startAt = new Date(entry.start_at)
          if (startAt > now) {
            return { data: null, error: 'Future time entries are not allowed' }
          }
          if (entry.end_at) {
            const endAt = new Date(entry.end_at)
            if (endAt > now) {
              return { data: null, error: 'Future time entries are not allowed' }
            }
          }
        }

        // Check for duplicate entry
        if (entry.end_at) {
          const { data: existing } = await supabase
            .from('time_entries')
            .select('id')
            .eq('user_id', user.id)
            .eq('start_at', entry.start_at)
            .eq('end_at', entry.end_at)
            .eq('description', entry.description)
            .maybeSingle()

          if (existing) {
            // Duplicate detected - allow but set allow_overlap = true
            entry.allow_overlap = true
          }
        }

        // Validate overlap if not explicitly allowed
        if (!entry.allow_overlap) {
          const overlapError = await service.checkOverlap(entry.start_at, entry.end_at || null)
          if (overlapError) {
            return { data: null, error: overlapError }
          }
        }

        // Include allow_future in payload (stored in DB; default false for existing behavior)
        const entryWithUserId = {
          ...entry,
          user_id: user.id,
          allow_future: entry.allow_future ?? false,
        }

        const { data, error } = await supabase
          .from('time_entries')
          .insert(entryWithUserId)
          .select()
          .single()

        if (error) {
          return { data: null, error: error.message }
        }

        return { data: data as TimeEntry, error: null }
      } catch {
        return { data: null, error: 'Failed to create time entry' }
      }
    },

    async getById(id: string): Promise<{ data: TimeEntry | null; error: string | null }> {
      const { data, error } = await supabase
        .from('time_entries')
        .select('*')
        .eq('id', id)
        .single()

      if (error) {
        return { data: null, error: error.message }
      }

      return { data: data as TimeEntry, error: null }
    },

    async getByUser(userId?: string): Promise<{ data: TimeEntry[]; error: string | null }> {
      const { data: { user } } = await supabase.auth.getUser()
      const targetUserId = userId || user?.id

      if (!targetUserId) {
        return { data: [], error: 'User not authenticated' }
      }

      const { data, error } = await supabase
        .from('time_entries')
        .select('*')
        .eq('user_id', targetUserId)
        .order('start_at', { ascending: false })

      if (error) {
        return { data: [], error: error.message }
      }

      return { data: (data || []) as TimeEntry[], error: null }
    },

    async getRunningTimer(): Promise<{ data: TimeEntry | null; error: string | null }> {
      const { data: { user } } = await supabase.auth.getUser()

      if (!user) {
        return { data: null, error: 'User not authenticated' }
      }

      // Use maybeSingle() instead of single() to handle 0 rows gracefully (no running timer)
      const { data, error } = await supabase
        .from('time_entries')
        .select('*')
        .eq('user_id', user.id)
        .is('end_at', null)
        .maybeSingle()

      if (error) {
        return { data: null, error: error.message }
      }

      return { data: data as TimeEntry | null, error: null }
    },

    async update(id: string, updates: UpdateTimeEntryInput): Promise<{ data: TimeEntry | null; error: string | null }> {
      try {
        // Check if entry exists and get current values
        const { data: current } = await service.getById(id)
        if (!current) {
          return { data: null, error: 'Time entry not found' }
        }

        // Validate future entries (skip when user explicitly allows future dates; keep 5-min grace for stopping running timer)
        if (!updates.allow_future) {
          const now = new Date()
          if (updates.start_at) {
            const startAt = new Date(updates.start_at)
            if (startAt > now) {
              return { data: null, error: 'Future time entries are not allowed' }
            }
          }
          if (updates.end_at) {
            const endAt = new Date(updates.end_at)
            const isStoppingRunningTimer = current.end_at === null
            const maxAllowedFuture = isStoppingRunningTimer ? 5 * 60 * 1000 : 0 // 5 minutes for timer stop, 0 otherwise
            if (endAt.getTime() > now.getTime() + maxAllowedFuture) {
              return { data: null, error: 'Future time entries are not allowed' }
            }
          }
        }

        // Validate overlap only if time fields are being updated and not explicitly allowed
        const isUpdatingTime = updates.start_at !== undefined || updates.end_at !== undefined
        if (isUpdatingTime && !updates.allow_overlap && !current.allow_overlap) {
          const startAt = updates.start_at || current.start_at
          const endAt = updates.end_at !== undefined ? updates.end_at : current.end_at
          const overlapError = await service.checkOverlap(startAt, endAt, id)
          if (overlapError) {
            return { data: null, error: overlapError }
          }
        }

        // Pass updates to DB (allow_future stored when provided; omit undefined to avoid overwriting)
        const dbUpdates = Object.fromEntries(
          Object.entries(updates).filter(([, v]) => v !== undefined)
        ) as UpdateTimeEntryInput

        const { data, error } = await supabase
          .from('time_entries')
          .update(dbUpdates)
          .eq('id', id)
          .select()
          .single()

        if (error) {
          return { data: null, error: error.message }
        }

        return { data: data as TimeEntry, error: null }
      } catch {
        return { data: null, error: 'Failed to update time entry' }
      }
    },

    async delete(id: string): Promise<{ error: string | null }> {
      const { error } = await supabase
        .from('time_entries')
        .delete()
        .eq('id', id)

      if (error) {
        return { error: error.message }
      }

      return { error: null }
    },

    /** Returns overlapping entry ids (Edge Function when available, else client-side query). */
    async getOverlappingEntryIds(startAt: string, endAt: string | null, excludeId?: string): Promise<string[]> {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return []

      try {
        const body = { start_at: startAt, end_at: endAt, user_id: user.id, exclude_id: excludeId }
        const { data, error } = await supabase.functions.invoke('overlap-validation', { body })
        if (!error && data?.overlappingEntries != null) {
          const entries = data.overlappingEntries
          return Array.isArray(entries) ? entries.map((e: { id: string }) => e.id) : []
        }
        // Fallback: client-side query when Edge Function fails
        let query = supabase
          .from('time_entries')
          .select('id')
          .eq('user_id', user.id)
          .eq('allow_overlap', false)
        if (excludeId) query = query.neq('id', excludeId)
        if (endAt) {
          const { data: rows } = await query.lt('start_at', endAt).gt('end_at', startAt)
          return (rows ?? []).map((r: { id: string }) => r.id)
        }
        const { data: running } = await supabase
          .from('time_entries')
          .select('id')
          .eq('user_id', user.id)
          .eq('allow_overlap', false)
          .is('end_at', null)
        const runningIds = (running ?? []).map((r: { id: string }) => r.id).filter((id: string) => id !== excludeId)
        const { data: completed } = await supabase
          .from('time_entries')
          .select('id')
          .eq('user_id', user.id)
          .eq('allow_overlap', false)
          .not('end_at', 'is', null)
          .lt('start_at', new Date().toISOString())
          .gt('end_at', startAt)
        const completedIds = (completed ?? []).map((r: { id: string }) => r.id).filter((id: string) => id !== excludeId)
        return [...new Set([...runningIds, ...completedIds])]
      } catch {
        return []
      }
    },

    /** Set allow_overlap = true for the given entry ids (e.g. before creating an overlapping entry). */
    async setAllowOverlap(ids: string[]): Promise<{ error: string | null }> {
      if (ids.length === 0) return { error: null }
      const { error } = await supabase
        .from('time_entries')
        .update({ allow_overlap: true })
        .in('id', ids)
      return { error: error?.message ?? null }
    },

    async checkOverlap(startAt: string, endAt: string | null, excludeId?: string): Promise<string | null> {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        return 'User not authenticated'
      }

      // Use Edge Function for overlap validation
      try {
        const ids = await service.getOverlappingEntryIds(startAt, endAt, excludeId)
        if (ids.length > 0) {
          return 'This time entry overlaps with an existing entry'
        }
        return null
      } catch {
        // Fallback to client-side check if Edge Function fails
        let query = supabase
          .from('time_entries')
          .select('id')
          .eq('user_id', user.id)
          .eq('allow_overlap', false)

        if (excludeId) {
          query = query.neq('id', excludeId)
        }

        if (endAt) {
          // Check for overlaps with completed entries
          const { data, error } = await query
            .lt('start_at', endAt)
            .gt('end_at', startAt)

          if (error) {
            return 'Failed to check for overlaps'
          }

          if (data && data.length > 0) {
            return 'This time entry overlaps with an existing entry'
          }
        } else {
          // Check for overlaps with running timer
          const { data, error } = await query
            .or(`and(start_at.lt.${startAt},end_at.is.null),and(start_at.gte.${startAt},end_at.is.null)`)

          if (error) {
            return 'Failed to check for overlaps'
          }

          if (data && data.length > 0) {
            return 'This time entry overlaps with an existing entry'
          }
        }

        return null
      }
    },

    async stopTimer(entryId: string): Promise<{ data: TimeEntry | null; error: string | null }> {
      const { data: entry } = await service.getById(entryId)
      if (!entry || entry.end_at) {
        return { data: null, error: 'Timer not found or already stopped' }
      }

      const now = new Date().toISOString()
      const startTime = new Date(entry.start_at)
      const endTime = new Date(now)
      const duration = endTime.getTime() - startTime.getTime()
      const minDuration = 5 * 60 * 1000 // 5 minutes in milliseconds

      let finalEndAt = now

      // Auto-round to 5 minutes if stopped before 5 minutes
      if (duration < minDuration) {
        finalEndAt = new Date(startTime.getTime() + minDuration).toISOString()
      }

      return service.update(entryId, { end_at: finalEndAt })
    },
  }

  return service
}

export type TimeEntriesService = ReturnType<typeof createTimeEntriesService>
