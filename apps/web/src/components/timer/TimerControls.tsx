import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { timeEntriesService } from '@/services/timeEntries'
import { useToast } from '@/hooks/use-toast'
import { Play } from 'lucide-react'
import type { TimeEntry } from '@/types'

interface TimerControlsProps {
  entry: TimeEntry | null
  onUpdate: () => void
  /** Department to pre-fill when starting a timer (e.g. from calendar header company dropdown). */
  defaultDepartmentId?: string | null
  /** Called after a running timer is successfully stopped, with the stopped entry (end_at filled in). */
  onStopped?: (stoppedEntry: TimeEntry) => void
}

export function TimerControls({ entry, onUpdate, defaultDepartmentId = null, onStopped }: TimerControlsProps) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const queryClient = useQueryClient()

  const handleStart = async () => {
    // Company is optional: use selected department if any, otherwise null; fallback_work_label satisfies DB constraint
    const { error } = await timeEntriesService.create({
      description: t('timeEntry.newTimer'),
      start_at: new Date().toISOString(),
      end_at: null,
      fallback_work_label: t('timeEntry.generalWork'),
      department_id: defaultDepartmentId ?? null,
    })

    if (error) {
      toast({
        title: t('errors.generic'),
        description: error,
        variant: 'destructive',
      })
    } else {
      queryClient.invalidateQueries({ queryKey: ['runningTimer'] })
      queryClient.invalidateQueries({ queryKey: ['timeEntries'] })
      onUpdate()
    }
  }

  const handleStop = async () => {
    if (!entry) return

    const { data: stoppedEntry, error } = await timeEntriesService.stopTimer(entry.id)

    if (error) {
      toast({
        title: t('errors.generic'),
        description: error,
        variant: 'destructive',
      })
    } else {
      toast({
        title: t('common.success'),
        description: t('timeEntry.stop'),
      })
      onUpdate()
      if (stoppedEntry && onStopped) {
        onStopped(stoppedEntry)
      }
    }
  }

  if (entry) {
    return (
      <Button onClick={handleStop} variant="destructive" size="lg">
        {t('timeEntry.stop')}
      </Button>
    )
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      onClick={handleStart}
      className="h-10 w-10 shrink-0 rounded-full border-2 border-primary bg-background text-primary hover:bg-primary/10 hover:text-primary"
      aria-label={t('timeEntry.start')}
    >
      <Play className="h-4 w-4 fill-current" />
    </Button>
  )
}
