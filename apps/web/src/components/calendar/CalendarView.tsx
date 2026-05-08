import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { addDays, subDays, startOfWeek, format } from 'date-fns'
import { useAuth } from '@/contexts/AuthContext'
import { DEFAULT_TIMEZONE } from '@/lib/timezone'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { CalendarGrid } from './CalendarGrid'
import { Skeleton } from '@/components/ui/skeleton'
import { TimeEntryForm } from '../timeEntry/TimeEntryForm'
import { CalendarHeaderTimer } from '../timer/CalendarHeaderTimer'
import { timeEntriesService } from '@/services/timeEntries'
import { departmentsService } from '@/services/departments'
import { useToast } from '@/hooks/use-toast'
import { CalendarIcon, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import type { Department } from '@/types'
import type { TimeEntry } from '@/types'
import type { CreateTimeEntryInput, UpdateTimeEntryInput } from '@/services/timeEntries'

export type CalendarViewMode = '5day' | 'week' | 'day'

function CalendarGridSkeleton({ view }: { view: CalendarViewMode }) {
  const colCount = view === 'week' ? 7 : view === '5day' ? 5 : 1
  const hourRowPx = 112 // matches CalendarGrid HOUR_ROW_MIN_HEIGHT_PX
  return (
    <div className="border rounded-lg overflow-hidden flex flex-col">
      <div
        className="grid shrink-0 border-b bg-muted/30"
        style={{ gridTemplateColumns: `auto repeat(${colCount}, 1fr)` }}
      >
        <div className="border-r min-w-[4.5rem]" />
        {Array.from({ length: colCount }, (_, i) => (
          <div key={i} className="border-l p-2">
            <Skeleton className="h-4 w-full rounded" />
            <Skeleton className="h-3 w-12 mt-1 rounded" />
          </div>
        ))}
      </div>
      <div className="flex-1 min-h-0 overflow-hidden">
        <div className="grid grid-cols-[auto_1fr]">
          <div className="border-r">
            {Array.from({ length: 24 }, (_, i) => (
              <div
                key={i}
                className="border-b flex items-start justify-end pr-2"
                style={{ minHeight: hourRowPx }}
              >
                <Skeleton className="h-3 w-10 mt-1" />
              </div>
            ))}
          </div>
          <div className="grid border-l" style={{ gridTemplateColumns: `repeat(${colCount}, 1fr)` }}>
            {Array.from({ length: colCount }, (_, dayIdx) => (
              <div key={dayIdx} className="border-l">
                {Array.from({ length: 24 }, (_, hour) => (
                  <Skeleton
                    key={hour}
                    className="w-full rounded-none border-b"
                    style={{ minHeight: hourRowPx }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export function CalendarView() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const userTimezone = user?.timezone ?? DEFAULT_TIMEZONE
  const [currentDate, setCurrentDate] = useState(new Date())
  const [view, setView] = useState<CalendarViewMode>('5day')
  const [companyFilter, setCompanyFilter] = useState<string>('all')
  const [companyDropdownOpen, setCompanyDropdownOpen] = useState(false)
  const [companySearch, setCompanySearch] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editingEntry, setEditingEntry] = useState<TimeEntry | null>(null)
  const [selectedTimeRange, setSelectedTimeRange] = useState<{ start: Date; end: Date } | null>(null)

  const { data: entries = [], isLoading: entriesLoading } = useQuery({
    queryKey: ['timeEntries', currentDate, view],
    queryFn: async () => {
      const { data } = await timeEntriesService.getByUser()
      return data || []
    },
  })

  const { data: runningTimer } = useQuery({
    queryKey: ['runningTimer'],
    queryFn: async () => {
      const { data } = await timeEntriesService.getRunningTimer()
      return data
    },
  })

  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => {
      const { data } = await departmentsService.getAll(true)
      return data || []
    },
  })

  // Company selection is only for which department to use when starting a timer from the play button.
  // It does NOT filter the calendar — we always show all entries.

  const filteredDepartments = useMemo(() => {
    const q = companySearch.trim().toLowerCase()
    if (!q) return departments
    return departments.filter((d: Department) => d.name.toLowerCase().includes(q))
  }, [departments, companySearch])

  const createMutation = useMutation({
    mutationFn: async (data: CreateTimeEntryInput) => {
      const result = await timeEntriesService.create(data)
      if (result.error) throw new Error(result.error)
      return result.data
    },
    onSuccess: () => {
      toast({ title: t('common.success') })
      queryClient.invalidateQueries({ queryKey: ['timeEntries'] })
      queryClient.invalidateQueries({ queryKey: ['runningTimer'] })
      setFormOpen(false)
      setEditingEntry(null)
      setSelectedTimeRange(null)
    },
    onError: (error: Error) => {
      const description =
        error.message === 'Future time entries are not allowed'
          ? t('errors.futureTimeEntry')
          : error.message
      toast({
        title: t('errors.generic'),
        description,
        variant: 'destructive',
      })
    },
  })

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: UpdateTimeEntryInput }) => {
      const result = await timeEntriesService.update(id, data)
      if (result.error) throw new Error(result.error)
      return result.data
    },
    onSuccess: () => {
      toast({ title: t('common.success') })
      queryClient.invalidateQueries({ queryKey: ['timeEntries'] })
      setFormOpen(false)
      setEditingEntry(null)
    },
    onError: (error: Error) => {
      const description =
        error.message === 'Future time entries are not allowed'
          ? t('errors.futureTimeEntry')
          : error.message
      toast({
        title: t('errors.generic'),
        description,
        variant: 'destructive',
      })
    },
  })

  const handleTimeSelect = (start: Date, end: Date) => {
    const finalEnd = end > start ? end : addDays(start, 1)
    setSelectedTimeRange({ start, end: finalEnd })
    setEditingEntry(null)
    setFormOpen(true)
  }

  const handleEntryClick = (entryId: string) => {
    const entry = entries.find((e) => e.id === entryId)
    if (entry) {
      setEditingEntry(entry)
      setSelectedTimeRange(null)
      setFormOpen(true)
    }
  }

  const handleDeleteEntry = async (entryId: string) => {
    const { error } = await timeEntriesService.delete(entryId)
    if (error) {
      toast({
        title: t('errors.generic'),
        description: error,
        variant: 'destructive',
      })
    } else {
      toast({ title: t('common.success') })
      queryClient.invalidateQueries({ queryKey: ['timeEntries'] })
    }
  }

  const handleSubmit = async (data: CreateTimeEntryInput | UpdateTimeEntryInput) => {
    if (editingEntry) {
      updateMutation.mutate({ id: editingEntry.id, data: data as UpdateTimeEntryInput })
    } else {
      const submitData: CreateTimeEntryInput = {
        description: data.description || '',
        department_id: data.department_id ?? null,
        fallback_work_label: data.fallback_work_label ?? null,
        start_at: (data as CreateTimeEntryInput).start_at ?? selectedTimeRange?.start.toISOString() ?? new Date().toISOString(),
        end_at: (data as CreateTimeEntryInput).end_at ?? selectedTimeRange?.end.toISOString() ?? null,
        allow_overlap: data.allow_overlap ?? false,
        allow_future: (data as CreateTimeEntryInput).allow_future ?? false,
      }
      createMutation.mutate(submitData)
    }
  }

  const goToToday = () => setCurrentDate(new Date())

  const goToPrevious = () => {
    setCurrentDate((prev) => {
      if (view === 'day') return subDays(prev, 1)
      if (view === '5day') {
        const weekStart = startOfWeek(prev, { weekStartsOn: 1 })
        return subDays(weekStart, 7)
      }
      const weekStart = startOfWeek(prev, { weekStartsOn: 1 })
      return subDays(weekStart, 7)
    })
  }

  const goToNext = () => {
    setCurrentDate((prev) => {
      if (view === 'day') return addDays(prev, 1)
      if (view === '5day') {
        const weekStart = startOfWeek(prev, { weekStartsOn: 1 })
        return addDays(weekStart, 7)
      }
      const weekStart = startOfWeek(prev, { weekStartsOn: 1 })
      return addDays(weekStart, 7)
    })
  }

  const dateRangeLabel =
    view === 'day'
      ? format(currentDate, 'dd.MM.yyyy')
      : view === '5day'
        ? (() => {
            const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 })
            const mon = format(weekStart, 'dd.MM')
            const fri = format(addDays(weekStart, 4), 'dd.MM')
            return `${mon} - ${fri}`
          })()
        : (() => {
            const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 })
            const mon = format(weekStart, 'dd.MM')
            const sun = format(addDays(weekStart, 6), 'dd.MM')
            return `${mon} - ${sun}`
          })()

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Title */}
      <h1 className="text-3xl font-bold shrink-0">{t('calendar.title')}</h1>
      {/* Header toolbar – no outer card border; bottom border aligns with calendar grid */}
      <div className="shrink-0 overflow-visible bg-background py-3">
        <div className="flex flex-wrap items-center gap-3 overflow-visible">
          <div className="flex h-10 items-center gap-2 rounded-lg border border-primary/40 bg-background px-3">
          <CalendarIcon className="h-4 w-4 shrink-0 text-primary" />
          <Select value={view} onValueChange={(v) => setView(v as CalendarViewMode)}>
            <SelectTrigger className="h-10 w-[130px] border-0 bg-transparent px-2 shadow-none focus:ring-0 focus:ring-offset-0 outline-none">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="5day">{t('calendar.fiveDayView')}</SelectItem>
              <SelectItem value="week">{t('calendar.week')}</SelectItem>
              <SelectItem value="day">{t('calendar.day')}</SelectItem>
            </SelectContent>
          </Select>
          <div className="h-4 w-px shrink-0 bg-border" />
          <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0 text-primary hover:bg-primary/10" onClick={goToPrevious}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[120px] shrink-0 text-center text-sm font-medium tabular-nums text-primary">
            {dateRangeLabel}
          </span>
          <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0 text-primary hover:bg-primary/10" onClick={goToNext}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="sm" className="h-10 shrink-0 text-primary hover:bg-primary/10" onClick={goToToday}>
            {t('calendar.today')}
          </Button>
        </div>
        <Popover open={companyDropdownOpen} onOpenChange={(o) => { setCompanyDropdownOpen(o); if (!o) setCompanySearch('') }}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              role="combobox"
              aria-expanded={companyDropdownOpen}
              className="h-10 min-w-[10rem] w-[200px] shrink-0 justify-between rounded-lg border border-primary/40 bg-background text-foreground font-normal [&>span]:min-w-0 [&>span]:overflow-visible [&>span]:whitespace-nowrap [&>span]:text-foreground [&>span]:[line-clamp:unset]"
            >
              <span className="truncate">
                {companyFilter === 'all' ? t('calendar.selectCompany') : departments.find((d) => d.id === companyFilter)?.name ?? t('calendar.selectCompany')}
              </span>
              <ChevronDown className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
            <Command shouldFilter={false}>
              <CommandInput
                placeholder={t('common.search')}
                value={companySearch}
                onValueChange={setCompanySearch}
              />
              <CommandList>
                <CommandItem value="all" onSelect={() => { setCompanyFilter('all'); setCompanyDropdownOpen(false); setCompanySearch('') }}>
                  {t('calendar.selectCompany')}
                </CommandItem>
                {companySearch.trim() && filteredDepartments.length === 0 ? (
                  <CommandEmpty>{t('analytics.noCompanyFound')}</CommandEmpty>
                ) : (
                  filteredDepartments.map((d) => (
                    <CommandItem
                      key={d.id}
                      value={d.name}
                      onSelect={() => { setCompanyFilter(d.id); setCompanyDropdownOpen(false); setCompanySearch('') }}
                    >
                      {d.name}
                    </CommandItem>
                  ))
                )}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        <div className="ml-auto flex h-10 shrink-0 items-center gap-4">
          <CalendarHeaderTimer selectedDepartmentId={companyFilter === 'all' ? null : companyFilter} />
        </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        {entriesLoading ? (
          <CalendarGridSkeleton view={view} />
        ) : (
          <CalendarGrid
            date={currentDate}
            view={view}
            entries={entries}
            onTimeSelect={handleTimeSelect}
            onEntryClick={handleEntryClick}
            userTimezone={userTimezone}
          />
        )}
      </div>

      <TimeEntryForm
        key={formOpen ? (editingEntry?.id ?? 'create') : 'closed'}
        entry={
          editingEntry != null &&
          (editingEntry.end_at == null ||
            (runningTimer != null && editingEntry.id === runningTimer.id))
            ? { ...editingEntry, end_at: null }
            : editingEntry
        }
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) {
            setEditingEntry(null)
            setSelectedTimeRange(null)
          }
        }}
        onSubmit={handleSubmit}
        onDelete={handleDeleteEntry}
        selectedTimeRange={selectedTimeRange}
        isRunningTimer={editingEntry != null && runningTimer != null && editingEntry.id === runningTimer.id}
      />
    </div>
  )
}
