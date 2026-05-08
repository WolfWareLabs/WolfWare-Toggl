import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { timeEntriesService } from '@/services/timeEntries'
import { useRealtimeTimer } from '@/hooks/useRealtimeTimer'
import { TimerDisplay } from './TimerDisplay'
import { TimerControls } from './TimerControls'
import { EditRunningTimer } from './EditRunningTimer'
import { TimeEntryForm } from '@/components/timeEntry/TimeEntryForm'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import { useTranslation } from 'react-i18next'
import type { TimeEntry } from '@/types'
import type { UpdateTimeEntryInput } from '@/services/timeEntries'

export function TimerWidget() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  useRealtimeTimer()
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

  const { data: runningTimer, refetch, isLoading: timerLoading } = useQuery({
    queryKey: ['runningTimer'],
    queryFn: async () => {
      const { data, error } = await timeEntriesService.getRunningTimer()
      if (error && error !== 'User not authenticated') {
        throw new Error(error)
      }
      return data
    },
    refetchInterval: 1000, // Update every second
  })

  return (
    <>
      <Card>
        <CardContent className="p-6">
          {timerLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-8 w-full max-w-[140px] mx-auto" />
              <div className="flex justify-center gap-2">
                <Skeleton className="h-10 w-16" />
                <Skeleton className="h-10 w-16" />
              </div>
            </div>
          ) : runningTimer ? (
            <>
              <TimerDisplay entry={runningTimer} />
              <div className="mt-4 flex justify-center gap-2">
                <Button variant="outline" onClick={() => setEditDialogOpen(true)}>
                  {t('common.edit')}
                </Button>
                <TimerControls entry={runningTimer} onUpdate={() => refetch()} onStopped={handleTimerStopped} />
              </div>
            </>
          ) : (
            <div className="text-center">
              <TimerControls entry={null} onUpdate={() => refetch()} onStopped={handleTimerStopped} />
            </div>
          )}
        </CardContent>
      </Card>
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
