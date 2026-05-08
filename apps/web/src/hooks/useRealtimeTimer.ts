import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { TimeEntry } from '@/types'

export function useRealtimeTimer() {
  const queryClient = useQueryClient()

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null

    // Get current user to filter by user_id (required for RLS)
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return

      channel = supabase
        .channel('timer-changes')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'time_entries',
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            const newEntry = payload.new as TimeEntry | null
            const oldEntry = payload.old as TimeEntry | null
            // Only invalidate if it's a running timer (end_at is null)
            if (newEntry && !newEntry.end_at) {
              queryClient.invalidateQueries({ queryKey: ['runningTimer'] })
              queryClient.invalidateQueries({ queryKey: ['timeEntries'] })
            } else if (oldEntry && !oldEntry.end_at && newEntry?.end_at) {
              // Timer was stopped
              queryClient.invalidateQueries({ queryKey: ['runningTimer'] })
              queryClient.invalidateQueries({ queryKey: ['timeEntries'] })
            }
          }
        )
        .subscribe()
    })

    return () => {
      if (channel) {
        supabase.removeChannel(channel)
      }
    }
  }, [queryClient])
}
