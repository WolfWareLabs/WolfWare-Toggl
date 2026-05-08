import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/contexts/AuthContext'
import { useTheme } from '@/contexts/ThemeContext'
import { supabase } from '@/lib/supabase'
import { startOfDay, endOfDay, startOfWeek, endOfWeek, format, addDays, differenceInDays, parseISO } from 'date-fns'
import { mk } from 'date-fns/locale'
import { toUserTimezone, getCurrentTimeInTimezone, fromUserTimezone, formatDateInTimezone, DEFAULT_TIMEZONE } from '@/lib/timezone'
import { fromZonedTime } from 'date-fns-tz'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Calendar } from '@/components/ui/calendar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { ExportButton } from '@/components/analytics/ExportButton'
import { UserFilter } from '@/components/analytics/UserFilter'
import { DepartmentFilter } from '@/components/analytics/DepartmentFilter'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/EmptyState'
import { BarChart3, ChevronDown, ChevronLeft, ChevronRight, ArrowLeft } from 'lucide-react'
import type { TimeEntryWithRelations } from '@/types'

/** Format hours as H:MM:SS so it's clear whether value is hours or minutes (e.g. "0:10:00" = 10 min, "1:30:00" = 1h 30m). */
function formatDuration(hours: number): string {
  const totalSeconds = Math.round(hours * 3600)
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = totalSeconds % 60
  return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

/** Round up to next half-hour (0.5 step). Used for Y-axis domain so ticks are equally spaced. */
function roundUpToHalfHour(hours: number): number {
  if (hours <= 0) return 0.5
  return Math.ceil(hours * 2) / 2
}

/** Format hours for Y-axis labels: only :00 or :30 (e.g. "0:00", "0:30", "1:00", "3:30"). */
function formatHoursForAxis(hours: number): string {
  const h = Math.floor(hours)
  const m = Math.round((hours - h) * 60)
  const minutes = m === 30 ? 30 : 0
  return `${h}:${minutes.toString().padStart(2, '0')}`
}

/** Chart colors for projects — light and dark palettes */
const ANALYTICS_COLORS_LIGHT = ['#041E4B', '#5B9BD5', '#2EC4B0', '#7B68EE', '#F4A261']
const ANALYTICS_COLORS_DARK = ['#6B9FD6', '#8EC5E8', '#4EDED0', '#A695FF', '#F7C78E']

/**
 * Returns every calendar day in [start, end] in the user's timezone (yyyy-MM-dd).
 * Chart shows full selected range (all dates visible); bars only for periods with tracked hours.
 * Same for This Month / Last 30 Days when re-added.
 */
function getDayKeysInRange(start: Date, end: Date, tz: string): string[] {
  const firstDayStr = formatDateInTimezone(start, 'yyyy-MM-dd', tz)
  const lastDayStr = formatDateInTimezone(end, 'yyyy-MM-dd', tz)
  const keys: string[] = []
  let current = fromZonedTime(parseISO(firstDayStr + 'T12:00:00'), tz)
  let dayStr = formatDateInTimezone(current, 'yyyy-MM-dd', tz)
  while (dayStr <= lastDayStr) {
    keys.push(dayStr)
    current = addDays(current, 1)
    dayStr = formatDateInTimezone(current, 'yyyy-MM-dd', tz)
  }
  return keys
}

/**
 * Returns every week (Monday date yyyy-MM-dd) that overlaps [start, end] in the user's timezone.
 * Full range visible; bars only for weeks with tracked hours.
 */
function getWeekKeysInRange(start: Date, end: Date, tz: string): string[] {
  const firstDayStr = formatDateInTimezone(start, 'yyyy-MM-dd', tz)
  const lastDayStr = formatDateInTimezone(end, 'yyyy-MM-dd', tz)
  const firstDay = fromZonedTime(parseISO(firstDayStr + 'T12:00:00'), tz)
  const lastDay = fromZonedTime(parseISO(lastDayStr + 'T12:00:00'), tz)
  const isoDayFirst = parseInt(formatDateInTimezone(firstDay, 'i', tz), 10)
  const isoDayLast = parseInt(formatDateInTimezone(lastDay, 'i', tz), 10)
  const firstMonday = addDays(firstDay, -(isoDayFirst - 1))
  const lastMonday = addDays(lastDay, -(isoDayLast - 1))
  const keys: string[] = []
  let current = firstMonday
  while (current <= lastMonday) {
    keys.push(formatDateInTimezone(current, 'yyyy-MM-dd', tz))
    current = addDays(current, 7)
  }
  return keys
}

type DatePreset = 'today' | 'thisWeek' | 'custom'
type GroupBy = 'day' | 'week'

export type AnalyticsProcessed = {
  dailyStacked: Array<Record<string, string | number>>
  totalBarData: Array<Record<string, string | number>>
  projectRows: Array<{ name: string; hours: number }>
  projectKeys: string[]
  totalHours: number
}

export function Analytics() {
  const { t, i18n } = useTranslation()
  const { user, isAdmin } = useAuth()
  const { theme } = useTheme()
  const ANALYTICS_COLORS = theme === 'dark' ? ANALYTICS_COLORS_DARK : ANALYTICS_COLORS_LIGHT
  const userTimezone = user?.timezone ?? DEFAULT_TIMEZONE
  const [datePreset, setDatePreset] = useState<DatePreset>('thisWeek')
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string | null>(null)
  const [customDateRange, setCustomDateRange] = useState<{ from: Date | undefined; to: Date | undefined }>({
    from: undefined,
    to: undefined,
  })
  const [datePickerOpen, setDatePickerOpen] = useState(false)
  const [datePickerView, setDatePickerView] = useState<'presets' | 'calendar'>('presets')
  const [dateOffset, setDateOffset] = useState(0)

  /** Label for the date range trigger button */
  const dateRangeTriggerLabel = useMemo(() => {
    if (datePreset === 'custom' && customDateRange.from && customDateRange.to) {
      return `${format(customDateRange.from, 'MMM dd, yyyy')} – ${format(customDateRange.to, 'MMM dd, yyyy')}`
    }
    if (datePreset === 'custom' && customDateRange.from) {
      return `${format(customDateRange.from, 'MMM dd, yyyy')} – …`
    }
    const nowInTZ = getCurrentTimeInTimezone(userTimezone)
    if (datePreset === 'today') {
      if (dateOffset === 0) return t('analytics.presets.today')
      const targetDay = addDays(nowInTZ, dateOffset)
      return format(targetDay, 'EEE, MMM dd, yyyy')
    }
    if (datePreset === 'thisWeek') {
      if (dateOffset === 0) return t('analytics.presets.thisWeek')
      const targetWeekDay = addDays(nowInTZ, dateOffset * 7)
      const weekStart = startOfWeek(targetWeekDay, { weekStartsOn: 1 })
      const weekEnd = endOfWeek(targetWeekDay, { weekStartsOn: 1 })
      return `${format(weekStart, 'MMM dd')} – ${format(weekEnd, 'MMM dd, yyyy')}`
    }
    return t('analytics.presets.custom')
  }, [datePreset, customDateRange, dateOffset, t, userTimezone])

  const handlePresetSelect = (preset: DatePreset) => {
    if (preset === 'custom') {
      setDatePreset('custom')
      setDatePickerView('calendar')
      // Don't close – transition to calendar view
    } else {
      setDatePreset(preset)
      setCustomDateRange({ from: undefined, to: undefined })
      setDatePickerOpen(false)
      setDatePickerView('presets')
      setDateOffset(0)
    }
  }

  const canNavigate = datePreset === 'today' || datePreset === 'thisWeek'

  const isValidFilter = isAdmin
    ? selectedUserId != null || selectedDepartmentId != null
    : true

  const getDateRange = (): { start: Date; end: Date } => {
    if (datePreset === 'custom' && customDateRange.from && customDateRange.to) {
      return { start: startOfDay(customDateRange.from), end: endOfDay(customDateRange.to) }
    }
    const nowInTZ = getCurrentTimeInTimezone(userTimezone)
    switch (datePreset) {
      case 'today': {
        const targetDay = addDays(nowInTZ, dateOffset)
        return {
          start: fromUserTimezone(startOfDay(targetDay), userTimezone),
          end: fromUserTimezone(endOfDay(targetDay), userTimezone),
        }
      }
      case 'thisWeek': {
        const targetWeekDay = addDays(nowInTZ, dateOffset * 7)
        return {
          start: fromUserTimezone(startOfWeek(targetWeekDay, { weekStartsOn: 1 }), userTimezone),
          end: fromUserTimezone(endOfWeek(targetWeekDay, { weekStartsOn: 1 }), userTimezone),
        }
      }
      default:
        return {
          start: fromUserTimezone(startOfWeek(nowInTZ, { weekStartsOn: 1 }), userTimezone),
          end: fromUserTimezone(endOfWeek(nowInTZ, { weekStartsOn: 1 }), userTimezone),
        }
    }
  }

  /** Granularity derived from preset: today/thisWeek → day; custom → week if range > 14 days, else day. */
  const derivedGroupBy = (): GroupBy => {
    if (datePreset === 'today' || datePreset === 'thisWeek') return 'day'
    if (datePreset === 'custom' && customDateRange.from && customDateRange.to) {
      const range = getDateRange()
      return differenceInDays(range.end, range.start) > 14 ? 'week' : 'day'
    }
    return 'day'
  }

  const { data: analyticsData, isLoading } = useQuery({
    queryKey: ['analytics', datePreset, dateOffset, selectedUserId, selectedDepartmentId, customDateRange.from?.toISOString(), customDateRange.to?.toISOString(), userTimezone, i18n.language],
    enabled: isValidFilter,
    queryFn: async () => {
      const range = getDateRange()
      const groupBy = derivedGroupBy()
      let query = supabase
        .from('time_entries')
        .select(`
          *,
          profiles:user_id (first_name, last_name, email),
          departments:department_id (name)
        `)
        .gte('start_at', range.start.toISOString())
        .lte('start_at', range.end.toISOString())
        .not('end_at', 'is', null)
        .order('start_at', { ascending: false })

      // RLS will automatically filter for regular users
      // Admins can see all, but we can still filter by selectedUserId if provided
      if (!isAdmin && user) {
        // Regular users - RLS handles this, but explicit filter for clarity
        query = query.eq('user_id', user.id)
      } else if (selectedUserId && isAdmin) {
        query = query.eq('user_id', selectedUserId)
      }

      if (selectedDepartmentId) {
        query = query.eq('department_id', selectedDepartmentId)
      }

      const { data, error } = await query

      if (error) {
        throw new Error(error.message)
      }

      const processed = processAnalyticsData(data || [], groupBy, userTimezone, range)
      return {
        entries: data || [],
        ...processed,
      }
    },
  })

  function processAnalyticsData(
    entries: TimeEntryWithRelations[],
    groupBy: GroupBy,
    tz: string,
    range: { start: Date; end: Date }
  ): AnalyticsProcessed {
    const totalHours = entries.reduce((sum, entry) => {
      const start = new Date(entry.start_at)
      const end = entry.end_at ? new Date(entry.end_at) : new Date()
      return sum + (end.getTime() - start.getTime()) / (1000 * 60 * 60)
    }, 0)

    const byProject: Record<string, number> = {}
    const dailyByProject: Record<string, Record<string, number>> = {}

    const getProjectName = (e: TimeEntryWithRelations) =>
      e.departments?.name || e.fallback_work_label || t('analytics.noCompany')

    entries.forEach((entry) => {
      const start = new Date(entry.start_at)
      const end = entry.end_at ? new Date(entry.end_at) : new Date()
      const hours = (end.getTime() - start.getTime()) / (1000 * 60 * 60)
      const projectName = getProjectName(entry)
      byProject[projectName] = (byProject[projectName] || 0) + hours

      const dateInTZ = toUserTimezone(entry.start_at, tz)
      let periodKey: string
      switch (groupBy) {
        case 'day':
          periodKey = formatDateInTimezone(new Date(entry.start_at), 'yyyy-MM-dd', tz)
          break
        case 'week': {
          const isoDay = parseInt(formatDateInTimezone(dateInTZ, 'i', tz), 10)
          const monday = addDays(dateInTZ, -(isoDay - 1))
          periodKey = formatDateInTimezone(monday, 'yyyy-MM-dd', tz)
          break
        }
        default:
          periodKey = formatDateInTimezone(new Date(entry.start_at), 'yyyy-MM-dd', tz)
      }
      if (!dailyByProject[periodKey]) dailyByProject[periodKey] = {}
      dailyByProject[periodKey][projectName] = (dailyByProject[periodKey][projectName] || 0) + hours
    })

    const projectRows = Object.entries(byProject)
      .map(([name, hours]) => ({ name, hours: Number(hours.toFixed(4)) }))
      .sort((a, b) => b.hours - a.hours)
    const projectKeys = projectRows.map((r) => r.name)

    // Chart shows full selected range (all dates visible on graph); bars only for periods with tracked hours. Same rule when This Month and Last 30 Days are re-added.
    const periodKeys =
      groupBy === 'day'
        ? getDayKeysInRange(range.start, range.end, tz)
        : getWeekKeysInRange(range.start, range.end, tz)
    const dateLocale = i18n.language === 'mk' ? mk : undefined
    const dailyStacked: Array<Record<string, string | number>> = periodKeys.map((key) => {
      const row = dailyByProject[key] || {}
      const total = Object.values(row).reduce((a, b) => a + b, 0)
      let label: string
      if (groupBy === 'day') {
        const d = key.length === 10 ? new Date(key + 'T12:00:00') : null
        label = d ? format(d, 'EEE dd.MM', { locale: dateLocale }).toUpperCase() : key
      } else {
        const d = key.length === 10 ? new Date(key + 'T12:00:00') : null
        label = d ? format(d, 'dd MMM yyyy', { locale: dateLocale }) : key
      }
      const out: Record<string, string | number> = { label, totalHours: Number(total.toFixed(4)) }
      projectKeys.forEach((k) => {
        out[k] = Number((row[k] || 0).toFixed(4))
      })
      return out
    })

    const totalBarData = [
      (() => {
        const out: Record<string, string | number> = { name: 'TOTAL', totalHours }
        projectKeys.forEach((k) => {
          out[k] = Number((byProject[k] || 0).toFixed(4))
        })
        return out
      })(),
    ]

    return {
      dailyStacked,
      totalBarData,
      projectRows,
      projectKeys,
      totalHours,
    }
  }

  const colorByKey = useMemo(() => {
    const map: Record<string, string> = {}
    analyticsData?.projectKeys.forEach((key, i) => {
      map[key] = ANALYTICS_COLORS[i % ANALYTICS_COLORS.length]
    })
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analyticsData?.projectKeys, theme])

  return (
    <div className="flex-1 min-h-0 overflow-auto bg-background">
      <div className="p-6">
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <h1 className="text-3xl font-bold">{t('analytics.title')}</h1>
            <ExportButton
              dateRange={getDateRange()}
              userId={selectedUserId}
              departmentId={selectedDepartmentId}
              canExport={isValidFilter}
              isAdmin={isAdmin}
            />
          </div>

        <div className={`grid gap-x-4 gap-y-4 items-end ${isAdmin ? 'md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] max-w-3xl' : 'md:grid-cols-1 max-w-sm'}`}>
          <div className="space-y-2">
            <label className="text-sm font-medium text-muted-foreground">{t('analytics.dateRange')}</label>
            <div className="flex items-center gap-1">
              {canNavigate && (
                <Button
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 shrink-0"
                  onClick={() => setDateOffset((o) => o - 1)}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
              )}
            <Popover
              open={datePickerOpen}
              onOpenChange={(open) => {
                setDatePickerOpen(open)
                if (open) {
                  // If already in custom mode, go straight to calendar
                  setDatePickerView(datePreset === 'custom' ? 'calendar' : 'presets')
                }
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={datePickerOpen}
                  className="flex-1 min-w-0 justify-between text-left font-normal"
                >
                  <span className="truncate">{dateRangeTriggerLabel}</span>
                  <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                {datePickerView === 'presets' ? (
                  <div className="p-1 min-w-[200px]">
                    {(['today', 'thisWeek', 'custom'] as DatePreset[]).map((preset) => (
                      <button
                        key={preset}
                        className={`w-full text-left px-3 py-2 text-sm rounded-md transition-colors
                          ${datePreset === preset
                            ? 'bg-accent text-accent-foreground font-medium'
                            : 'hover:bg-accent hover:text-accent-foreground'
                          }`}
                        onClick={() => handlePresetSelect(preset)}
                      >
                        {t(`analytics.presets.${preset}`)}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center gap-2 px-3 pt-3 pb-1">
                      <button
                        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                        onClick={() => setDatePickerView('presets')}
                      >
                        <ArrowLeft className="h-3 w-3" />
                        {t('analytics.dateRange')}
                      </button>
                    </div>
                    <Calendar
                      mode="range"
                      selected={{ from: customDateRange.from, to: customDateRange.to }}
                      onSelect={(range) => {
                        if (range?.from) {
                          setCustomDateRange({ from: range.from, to: range.to })
                        }
                      }}
                      numberOfMonths={2}
                    />
                  </div>
                )}
              </PopoverContent>
            </Popover>
              {canNavigate && (
                <Button
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 shrink-0"
                  onClick={() => setDateOffset((o) => o + 1)}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          {isAdmin && (
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">{t('analytics.filterUser')}</label>
              <UserFilter value={selectedUserId} onChange={setSelectedUserId} />
            </div>
          )}
          {isAdmin && (
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">{t('analytics.filterCompany')}</label>
              <DepartmentFilter value={selectedDepartmentId} onChange={setSelectedDepartmentId} />
            </div>
          )}
        </div>

        {!isValidFilter ? (
          <EmptyState
            icon={BarChart3}
            title={t('analytics.title')}
            description={t('analytics.selectUserOrDepartment')}
          />
        ) : isLoading ? (
          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-48" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-96 w-full" />
            </CardContent>
          </Card>
        ) : analyticsData ? (
          <Card className="overflow-hidden">
            <CardContent className="p-6 space-y-8">
              {/* Daily stacked bar chart */}
              <div>
                {(() => {
                  const maxHours = Math.max(
                    ...analyticsData.dailyStacked.map((d) => Number(d.totalHours)),
                    0.5
                  )
                  const yDomainMax = roundUpToHalfHour(maxHours)
                  const yTicks: number[] = []
                  for (let v = 0; v <= yDomainMax; v += 0.5) {
                    yTicks.push(v)
                  }
                  return (
                <ResponsiveContainer width="100%" height={320}>
                  <BarChart
                    data={analyticsData.dailyStacked}
                    margin={{ top: 24, right: 16, left: 56, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      width={48}
                      domain={[0, yDomainMax]}
                      ticks={yTicks}
                      tickFormatter={formatHoursForAxis}
                      tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length || payload[0].payload == null) return null
                        const row = payload[0].payload as Record<string, string | number>
                        const totalHours = Number(row.totalHours ?? 0)
                        return (
                          <div className="rounded-lg border border-border bg-background px-3 py-2 shadow-md text-sm">
                            <div className="font-semibold border-b border-border pb-1 mb-1">{label}</div>
                            {payload.map((entry) => (
                              <div key={String(entry.name)} className="flex justify-between gap-4" style={{ color: entry.color }}>
                                {entry.name}: {formatDuration(Number(entry.value))}
                              </div>
                            ))}
                            <div className="font-semibold border-t border-border pt-1 mt-1 flex justify-between gap-4">
                              Total: {formatDuration(totalHours)}
                            </div>
                          </div>
                        )
                      }}
                    />
                    {analyticsData.projectKeys.map((key, i) => (
                      <Bar
                        key={key}
                        dataKey={key}
                        stackId="day"
                        fill={ANALYTICS_COLORS[i % ANALYTICS_COLORS.length]}
                        radius={4}
                        name={key}
                        label={
                          i === 0
                            ? {
                                position: 'top',
                                formatter: (...args: unknown[]) => {
                                  const props = args[2]
                                  const payload =
                                    props != null && typeof props === 'object' && 'payload' in props
                                      ? (props as { payload: Record<string, unknown> }).payload
                                      : undefined
                                  if (payload == null) return ''
                                  const total = Number(payload.totalHours)
                                  if (Number.isNaN(total) || total <= 0) return ''
                                  return formatDuration(total)
                                },
                              }
                                : false
                        }
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
                  )
                })()}
              </div>

              {/* TOTAL horizontal stacked bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                    {t('analytics.totalLabel')}
                  </span>
                  <span className="text-sm font-semibold tabular-nums">
                    {formatDuration(analyticsData.totalHours)}
                  </span>
                </div>
                <ResponsiveContainer width="100%" height={24}>
                  <BarChart
                    layout="vertical"
                    data={analyticsData.totalBarData}
                    margin={{ top: 0, right: 0, left: 0, bottom: 0 }}
                  >
                    <XAxis type="number" hide domain={[0, analyticsData.totalHours || 1]} />
                    <YAxis type="category" dataKey="name" hide width={0} />
                    {analyticsData.projectKeys.map((key, i) => (
                      <Bar
                        key={key}
                        dataKey={key}
                        stackId="total"
                        fill={ANALYTICS_COLORS[i % ANALYTICS_COLORS.length]}
                        radius={4}
                        barSize={24}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Project breakdown */}
              {(() => {
                // Show percentage when viewing a single user across all companies
                const showPct = selectedDepartmentId == null && (!isAdmin || selectedUserId != null)
                return (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                    {t('analytics.project')}
                  </span>
                  <div className="flex items-center gap-4">
                    {showPct && (
                      <span className="text-sm font-semibold uppercase tracking-wide text-muted-foreground w-14 text-right">
                        {t('analytics.share')}
                      </span>
                    )}
                    <span className="text-sm font-semibold uppercase tracking-wide text-muted-foreground w-[6.5rem] text-right">
                      {t('analytics.duration')}
                    </span>
                  </div>
                </div>
                {analyticsData.projectRows.map((row) => {
                  const pct = showPct && analyticsData.totalHours > 0
                    ? ((row.hours / analyticsData.totalHours) * 100).toFixed(1)
                    : null
                  return (
                  <div key={row.name} className="flex items-center justify-between">
                    <span className="text-sm font-medium" style={{ color: colorByKey[row.name] ?? 'inherit' }}>
                      {row.name}
                    </span>
                    <div className="flex items-center gap-4">
                      {pct != null && (
                        <span className="text-sm tabular-nums text-muted-foreground w-14 text-right">
                          {pct}%
                        </span>
                      )}
                      <span className="text-sm tabular-nums w-[6.5rem] text-right">
                        {formatDuration(row.hours)}
                      </span>
                    </div>
                  </div>
                  )
                })}
              </div>
                )
              })()}
          </CardContent>
          </Card>
        ) : (
          <EmptyState
            icon={BarChart3}
            title={t('analytics.noData')}
            description={t('analytics.noDataDescription')}
          />
        )}
        </div>
      </div>
    </div>
  )
}
