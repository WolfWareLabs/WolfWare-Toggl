import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { intervalToDuration } from 'date-fns'
import { useAuth } from '@/contexts/AuthContext'
import { formatInUserTimezone } from '@/lib/timezone'
import type { TimeEntry } from '@/types'

interface TimerDisplayProps {
  entry: TimeEntry
  /** When true, render only the elapsed time in small font (e.g. for header) */
  compact?: boolean
}

export function TimerDisplay({ entry, compact }: TimerDisplayProps) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const userTimezone = user?.timezone || 'Europe/Skopje'
  const [elapsed, setElapsed] = useState('00:00:00')
  const [startTimeDisplay, setStartTimeDisplay] = useState('')

  useEffect(() => {
    const startTime = formatInUserTimezone(entry.start_at, 'HH:mm', userTimezone)
    setStartTimeDisplay(startTime)

    const updateElapsed = () => {
      const start = new Date(entry.start_at)
      const end = entry.end_at ? new Date(entry.end_at) : new Date()
      const duration = intervalToDuration({ start, end })
      const hours = String(duration.hours || 0).padStart(2, '0')
      const minutes = String(duration.minutes || 0).padStart(2, '0')
      const seconds = String(duration.seconds || 0).padStart(2, '0')
      setElapsed(`${hours}:${minutes}:${seconds}`)
    }

    updateElapsed()
    const interval: ReturnType<typeof setInterval> | null = entry.end_at ? null : setInterval(updateElapsed, 1000)
    return () => { if (interval) clearInterval(interval) }
  }, [entry.start_at, entry.end_at, userTimezone])

  if (compact) {
    return <span className="font-mono text-sm font-medium tabular-nums">{elapsed}</span>
  }

  return (
    <div className="text-center">
      <div className="text-4xl font-mono font-bold mb-2">{elapsed}</div>
      <div className="text-sm text-muted-foreground">
        {entry.end_at 
          ? `${t('timeEntry.stopped')} • ${t('timeEntry.startedAt')} ${startTimeDisplay}`
          : `${t('timeEntry.running')} • ${t('timeEntry.startedAt')} ${startTimeDisplay}`
        }
      </div>
    </div>
  )
}
