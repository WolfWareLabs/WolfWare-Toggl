import { useEffect, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useRealtimeTimer } from '@/hooks/useRealtimeTimer'
import { timeEntriesService } from '@/services/timeEntries'
import { TimerControls } from './TimerControls'
import { TimerDisplay } from './TimerDisplay'
import { EditRunningTimer } from './EditRunningTimer'
import { TimeEntryForm } from '@/components/timeEntry/TimeEntryForm'
import { useToast } from '@/hooks/use-toast'
import type { TimeEntry } from '@/types'
import type { UpdateTimeEntryInput } from '@/services/timeEntries'

interface CalendarHeaderTimerProps {
  /** Department to use when starting a new timer from the play button. Does not filter the calendar. */
  selectedDepartmentId?: string | null
}

export function CalendarHeaderTimer({ selectedDepartmentId = null }: CalendarHeaderTimerProps) {
  const { t } = useTranslation()
  const { toast } = useToast()
  useRealtimeTimer()
  const queryClient = useQueryClient()
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [reviewEntry, setReviewEntry] = useState<TimeEntry | null>(null)
  const [reviewFormOpen, setReviewFormOpen] = useState(false)

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: UpdateTimeEntryInput }) => {
      const result = await timeEntriesService.update(id, data)
      if (result.error) throw new Error(result.error)
      return result.data
    },
    onSuccess: () => {
      toast({ title: t('common.success') })
      queryClient.invalidateQueries({ queryKey: ['timeEntries'] })
      queryClient.invalidateQueries({ queryKey: ['runningTimer'] })
      setReviewFormOpen(false)
      setReviewEntry(null)
    },
    onError: (error: Error) => {
      toast({
        title: t('errors.generic'),
        description: error.message,
        variant: 'destructive',
      })
    },
  })

  const handleTimerStopped = (stoppedEntry: TimeEntry) => {
    setReviewEntry(stoppedEntry)
    setReviewFormOpen(true)
  }

  const handleReviewSubmit = async (data: UpdateTimeEntryInput) => {
    if (!reviewEntry) return
    updateMutation.mutate({ id: reviewEntry.id, data })
  }

  const handleReviewDelete = async (entryId: string) => {
    const { error } = await timeEntriesService.delete(entryId)
    if (error) {
      toast({ title: t('errors.generic'), description: error, variant: 'destructive' })
    } else {
      toast({ title: t('common.success') })
      queryClient.invalidateQueries({ queryKey: ['timeEntries'] })
      setReviewFormOpen(false)
      setReviewEntry(null)
    }
  }

  const { data: runningTimer, refetch, isLoading } = useQuery({
    queryKey: ['runningTimer'],
    queryFn: async () => {
      const { data, error } = await timeEntriesService.getRunningTimer()
      if (error && error !== 'User not authenticated') throw new Error(error)
      return data
    },
    refetchInterval: 1000,
  })

  // When user changes the company selector and a timer is running, update the active time entry's company
  const prevSelectedDepartmentIdRef = useRef<string | null>(selectedDepartmentId ?? null)
  useEffect(() => {
    if (!runningTimer?.id) return
    const selectedDept = selectedDepartmentId ?? null
    if (prevSelectedDepartmentIdRef.current === selectedDept) return
    prevSelectedDepartmentIdRef.current = selectedDept

    const apply = async () => {
      const { error } = await timeEntriesService.update(runningTimer.id, { department_id: selectedDept })
      if (!error) {
        refetch()
        queryClient.invalidateQueries({ queryKey: ['timeEntries'] })
      }
    }
    apply()
  }, [selectedDepartmentId, runningTimer?.id, refetch, queryClient])

  if (isLoading) {
    return (
      <div className="flex h-10 items-center gap-2 font-mono text-sm tabular-nums text-primary">
        0:00:00
      </div>
    )
  }

  return (
    <>
      <div className="flex h-10 items-center gap-4">
        {runningTimer ? (
          <>
            <button
              type="button"
              onClick={() => setEditDialogOpen(true)}
              className="hover:underline"
              title="Edit running timer"
            >
              <TimerDisplay entry={runningTimer as TimeEntry} compact />
            </button>
            <TimerControls entry={runningTimer} onUpdate={() => refetch()} defaultDepartmentId={selectedDepartmentId} onStopped={handleTimerStopped} />
          </>
        ) : (
          <>
            <span className="font-mono text-sm text-primary tabular-nums">0:00:00</span>
            <TimerControls entry={null} onUpdate={() => refetch()} defaultDepartmentId={selectedDepartmentId} onStopped={handleTimerStopped} />
          </>
        )}
      </div>
      {runningTimer && (
        <EditRunningTimer
          entryId={runningTimer.id}
          open={editDialogOpen}
          onOpenChange={setEditDialogOpen}
        />
      )}
      <TimeEntryForm
        key={reviewFormOpen ? (reviewEntry?.id ?? 'review') : 'review-closed'}
        entry={reviewEntry}
        open={reviewFormOpen}
        onOpenChange={(open) => {
          setReviewFormOpen(open)
          if (!open) setReviewEntry(null)
        }}
        onSubmit={handleReviewSubmit}
        onDelete={handleReviewDelete}
      />
    </>
  )
}
