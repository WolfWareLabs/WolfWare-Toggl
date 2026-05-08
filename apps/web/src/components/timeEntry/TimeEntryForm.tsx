import { useState, useEffect, useRef, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { useAuth } from '@/contexts/AuthContext'
import { departmentsService } from '@/services/departments'
import { timeEntriesService } from '@/services/timeEntries'
import { utcToTimeString, timeStringToUTC, formatInUserTimezone } from '@/lib/timezone'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import type { TimeEntry, Department } from '@/types'
import type { CreateTimeEntryInput, UpdateTimeEntryInput } from '@/services/timeEntries'

interface TimeEntryFormProps {
  entry?: TimeEntry | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (data: CreateTimeEntryInput | UpdateTimeEntryInput) => Promise<void>
  onDelete?: (entryId: string) => Promise<void>
  selectedTimeRange?: { start: Date; end: Date } | null
  /** When true, end date/time are shown empty (for active/running timer). Overrides entry.end_at. */
  isRunningTimer?: boolean
}

export function TimeEntryForm({ entry, open, onOpenChange, onSubmit, onDelete, selectedTimeRange, isRunningTimer = false }: TimeEntryFormProps) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const { user } = useAuth()
  const userTimezone = user?.timezone || 'Europe/Skopje'
  const [formData, setFormData] = useState({
    description: '',
    department_id: '',
    fallback_work_label: '',
    start_date: '',
    start_time: '',
    end_date: '',
    end_time: '',
  })
  const [showFutureTimeError, setShowFutureTimeError] = useState(false)
  const [allowFuture, setAllowFuture] = useState(false)
  const [overlappingEntryIds, setOverlappingEntryIds] = useState<string[]>([])
  const [allowOverlap, setAllowOverlap] = useState(false)
  const [shakeKey, setShakeKey] = useState(0)
  const overlapCheckTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const formDataRef = useRef(formData)
  formDataRef.current = formData

  const { data: departments } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => {
      const { data } = await departmentsService.getAll(true)
      return data
    },
  })

  // Show empty end date/time when editing a running timer (by parent flag or missing end_at)
  const showEmptyEnd = Boolean(entry && (isRunningTimer || entry.end_at == null))

  useEffect(() => {
    if (entry) {
      const startDate = parseISO(entry.start_at)
      // Running timer: show empty end date/time. Use isRunningTimer from parent, or treat missing end_at as running.
      const hasEnd =
        !isRunningTimer &&
        entry.end_at != null &&
        String(entry.end_at).trim() !== ''
      const endDate = hasEnd ? parseISO(entry.end_at!) : null
      setFormData({
        description: entry.description,
        department_id: entry.department_id || '',
        fallback_work_label: entry.fallback_work_label || '',
        start_date: formatInUserTimezone(entry.start_at, 'yyyy-MM-dd', userTimezone),
        start_time: utcToTimeString(startDate, userTimezone),
        end_date: endDate ? formatInUserTimezone(entry.end_at!, 'yyyy-MM-dd', userTimezone) : '',
        end_time: endDate ? utcToTimeString(endDate, userTimezone) : '',
      })
    } else if (selectedTimeRange) {
      const startDate = selectedTimeRange.start
      const endDate = selectedTimeRange.end
      setFormData({
        description: '',
        department_id: '',
        fallback_work_label: '',
        start_date: formatInUserTimezone(startDate.toISOString(), 'yyyy-MM-dd', userTimezone),
        start_time: utcToTimeString(startDate, userTimezone),
        end_date: formatInUserTimezone(endDate.toISOString(), 'yyyy-MM-dd', userTimezone),
        end_time: utcToTimeString(endDate, userTimezone),
      })
    } else {
      const now = new Date()
      setFormData({
        description: '',
        department_id: '',
        fallback_work_label: '',
        start_date: format(now, 'yyyy-MM-dd'),
        start_time: format(now, 'HH:mm'),
        end_date: '',
        end_time: '',
      })
    }
  }, [entry, open, selectedTimeRange, userTimezone, isRunningTimer])

  // When dialog opens for a running timer, force end date/time empty (overrides any stale state)
  useEffect(() => {
    if (open && entry && (isRunningTimer || entry.end_at == null)) {
      setFormData((prev) => ({ ...prev, end_date: '', end_time: '' }))
    }
  }, [open, entry, isRunningTimer])

  useEffect(() => {
    if (open) {
      setShowFutureTimeError(false)
      setAllowFuture(false)
      setOverlappingEntryIds([])
      setAllowOverlap(Boolean(entry?.allow_overlap))
    } else {
      // Reset when form closes
      setOverlappingEntryIds([])
      setAllowOverlap(false)
    }
  }, [open, entry?.allow_overlap])

  // Run overlap check with current form data (uses formDataRef so delayed run has latest values)
  const runOverlapCheck = useCallback(async () => {
    const fd = formDataRef.current
    if (!fd.start_date || !fd.start_time) {
      setOverlappingEntryIds([])
      return
    }
    let startAt: string
    try {
      const startDate = new Date(`${fd.start_date}T${fd.start_time}`)
      const utcStart = timeStringToUTC(fd.start_time, startDate, userTimezone)
      startAt = utcStart.toISOString()
    } catch {
      setOverlappingEntryIds([])
      return
    }
    const emptyEnd = Boolean(entry && (isRunningTimer || entry.end_at == null))
    const endAt: string | null = emptyEnd
      ? null
      : fd.end_date && fd.end_time
        ? (() => {
            try {
              const endDate = new Date(`${fd.end_date}T${fd.end_time}`)
              return timeStringToUTC(fd.end_time, endDate, userTimezone).toISOString()
            } catch {
              return null
            }
          })()
        : null
    const ids = await timeEntriesService.getOverlappingEntryIds(startAt, endAt, entry?.id)
    setOverlappingEntryIds(ids)
  }, [userTimezone, entry, isRunningTimer])

  // When form opens: run overlap check after formData has been set (delay so state flush completes)
  useEffect(() => {
    if (!open) return
    const t = setTimeout(runOverlapCheck, 350)
    return () => clearTimeout(t)
  }, [open, runOverlapCheck])

  // Debounced overlap check when time fields change
  useEffect(() => {
    if (!open || !formData.start_date || !formData.start_time) {
      if (!open) return
      setOverlappingEntryIds([])
      return
    }
    if (overlapCheckTimeoutRef.current) {
      clearTimeout(overlapCheckTimeoutRef.current)
      overlapCheckTimeoutRef.current = null
    }
    overlapCheckTimeoutRef.current = setTimeout(runOverlapCheck, 500)
    return () => {
      if (overlapCheckTimeoutRef.current) {
        clearTimeout(overlapCheckTimeoutRef.current)
        overlapCheckTimeoutRef.current = null
      }
    }
  }, [
    open,
    formData.start_date,
    formData.start_time,
    formData.end_date,
    formData.end_time,
    showEmptyEnd,
    entry?.id,
    userTimezone,
    runOverlapCheck,
  ])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setShowFutureTimeError(false)

    if (!formData.department_id && !formData.fallback_work_label.trim()) {
      toast({
        title: t('errors.validation'),
        description: t('timeEntry.selectCompanyOrLabel'),
        variant: 'destructive',
      })
      return
    }

    // Convert times from user timezone to UTC
    let startAt: string
    let endAt: string | null = null

    if (formData.start_date && formData.start_time) {
      const startDate = new Date(`${formData.start_date}T${formData.start_time}`)
      const utcStart = timeStringToUTC(formData.start_time, startDate, userTimezone)
      startAt = utcStart.toISOString()
    } else {
      startAt = entry?.start_at || new Date().toISOString()
    }

    if (!showEmptyEnd && formData.end_date && formData.end_time) {
      const endDate = new Date(`${formData.end_date}T${formData.end_time}`)
      const utcEnd = timeStringToUTC(formData.end_time, endDate, userTimezone)
      endAt = utcEnd.toISOString()

      const startMs = new Date(startAt).getTime()
      const endMs = utcEnd.getTime()

      // End time is before start time — always invalid
      if (endMs < startMs) {
        toast({
          title: t('errors.validation'),
          description: t('timeEntry.endMustBeAfterStart'),
          variant: 'destructive',
        })
        return
      }

      // Same minute (time picker is HH:mm granularity) — bump end by 59s so entry fits within the minute block
      if (endMs === startMs) {
        const bumped = new Date(startMs + 59 * 1000)
        endAt = bumped.toISOString()
      }
    } else if (!showEmptyEnd && entry && entry.end_at) {
      endAt = entry.end_at
    }

    const now = new Date()
    const startDate = new Date(startAt)
    const endDate = endAt ? new Date(endAt) : null
    const isFuture = startDate > now || (endDate !== null && endDate > now)
    if (isFuture && !allowFuture) {
      setShowFutureTimeError(true)
      setShakeKey((k) => k + 1)
      return
    }

    const submitData: CreateTimeEntryInput | UpdateTimeEntryInput = {
      description: formData.description,
      department_id: (formData.department_id && formData.department_id !== 'none') ? formData.department_id : null,
      fallback_work_label: formData.fallback_work_label || null,
      start_at: startAt,
      end_at: endAt,
      ...(isFuture && allowFuture ? { allow_future: true } : {}),
      ...(allowOverlap ? { allow_overlap: true } : {}),
    }

    // Before create with allow_overlap, set existing overlapping entries to allow_overlap so they render side-by-side
    if (!entry && allowOverlap && overlappingEntryIds.length > 0) {
      const { error: setError } = await timeEntriesService.setAllowOverlap(overlappingEntryIds)
      if (setError) {
        toast({
          title: t('errors.generic'),
          description: setError,
          variant: 'destructive',
        })
        return
      }
    }

    await onSubmit(submitData)
    onOpenChange(false)
  }

  const clearFutureTimeError = () => {
    setShowFutureTimeError(false)
    setAllowFuture(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          showFutureTimeError && 'border-2 border-destructive'
        )}
      >
        <div
          key={shakeKey}
          className={cn(showFutureTimeError && 'animate-shake')}
        >
          <DialogHeader>
            <DialogTitle>{entry ? t('timeEntry.edit') : t('timeEntry.title')}</DialogTitle>
            <DialogDescription>
              {entry ? t('timeEntry.editEntry') : t('timeEntry.createNewEntry')}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="description">{t('timeEntry.description')}</Label>
            <Input
              id="description"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              required
              maxLength={500}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="department">{t('timeEntry.department')}</Label>
            <Select
              value={formData.department_id || 'none'}
              onValueChange={(value) => setFormData({ ...formData, department_id: value === 'none' ? '' : value, fallback_work_label: '' })}
            >
              <SelectTrigger>
                <SelectValue placeholder={t('timeEntry.selectCompany')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t('common.none')}</SelectItem>
                {departments?.map((dept: Department) => (
                  <SelectItem key={dept.id} value={dept.id}>
                    {dept.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {(!formData.department_id || formData.department_id === 'none') && (
            <div className="space-y-2">
              <Label htmlFor="fallback-label">{t('timeEntry.fallbackLabel')}</Label>
              <Input
                id="fallback-label"
                value={formData.fallback_work_label}
                onChange={(e) => setFormData({ ...formData, fallback_work_label: e.target.value })}
                required={!formData.department_id}
              />
            </div>
          )}
          {showFutureTimeError && (
            <div className="space-y-2">
              <p className="text-sm text-destructive" role="alert">
                {t('errors.futureTimeEntry')}
              </p>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowFuture}
                  onChange={(e) => setAllowFuture(e.target.checked)}
                  className="rounded border-input"
                />
                <span className="text-sm">{t('timeEntry.allowFuture')}</span>
              </label>
            </div>
          )}
          {overlappingEntryIds.length > 0 && (
            <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30 p-3">
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-amber-800 dark:text-amber-200" role="alert">
                  {t('timeEntry.overlapDetected')}
                </p>
                <label className="flex cursor-pointer items-center gap-2" htmlFor="allow-overlap">
                  <Switch
                    id="allow-overlap"
                    checked={allowOverlap}
                    onCheckedChange={setAllowOverlap}
                  />
                  <span className="text-sm text-amber-700 dark:text-amber-300">{t('timeEntry.allowOverlap')}</span>
                </label>
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="start-date">{t('timeEntry.startDate')}</Label>
              <Input
                id="start-date"
                type="date"
                value={formData.start_date}
                onChange={(e) => {
                  setFormData({ ...formData, start_date: e.target.value })
                  clearFutureTimeError()
                }}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="start-time">{t('timeEntry.startTime')}</Label>
              <Input
                id="start-time"
                type="time"
                value={formData.start_time}
                onChange={(e) => {
                  setFormData({ ...formData, start_time: e.target.value })
                  clearFutureTimeError()
                }}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="end-date">{t('timeEntry.endDate')}</Label>
              {showEmptyEnd ? (
                <div
                  id="end-date"
                  className="flex h-10 w-full rounded-md border border-input bg-muted px-3 py-2 text-sm text-muted-foreground"
                  aria-label={t('timeEntry.endDate')}
                >
                  —
                </div>
              ) : (
                <Input
                  id="end-date"
                  type="date"
                  value={formData.end_date}
                  onChange={(e) => {
                    setFormData({ ...formData, end_date: e.target.value })
                    clearFutureTimeError()
                  }}
                />
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="end-time">{t('timeEntry.endTime')}</Label>
              {showEmptyEnd ? (
                <div
                  id="end-time"
                  className="flex h-10 w-full rounded-md border border-input bg-muted px-3 py-2 text-sm text-muted-foreground"
                  aria-label={t('timeEntry.endTime')}
                >
                  —
                </div>
              ) : (
                <Input
                  id="end-time"
                  type="time"
                  value={formData.end_time}
                  onChange={(e) => {
                    setFormData({ ...formData, end_time: e.target.value })
                    clearFutureTimeError()
                  }}
                />
              )}
            </div>
          </div>
          <div className="flex justify-between">
            {entry && onDelete && (
              <Button
                type="button"
                variant="destructive"
                onClick={async () => {
                  if (confirm(t('timeEntry.confirmDelete'))) {
                    await onDelete(entry.id)
                    onOpenChange(false)
                  }
                }}
              >
                {t('common.delete')}
              </Button>
            )}
            <div className="flex gap-2 ml-auto">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit">{t('common.save')}</Button>
            </div>
          </div>
        </form>
        </div>
      </DialogContent>
    </Dialog>
  )
}
