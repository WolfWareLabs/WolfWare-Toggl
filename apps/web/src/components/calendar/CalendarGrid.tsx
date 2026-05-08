import { useState, useRef, useEffect, useMemo } from 'react'
import { addMinutes, startOfWeek } from 'date-fns'
import { cn } from '@/lib/utils'
import { getDayBoundsInUTC, formatDateInTimezone, DEFAULT_TIMEZONE } from '@/lib/timezone'
import type { CalendarViewMode } from './CalendarView'

interface EntrySegment {
  entry: { id: string; start_at: string; end_at: string | null; description: string }
  topPx: number
  heightPx: number
  continuesFromPrevious: boolean
  continuesToNext: boolean
  widthPercent: number
  leftPercent: number
}

interface CalendarGridProps {
  date: Date
  view: CalendarViewMode
  entries: Array<{ id: string; start_at: string; end_at: string | null; description: string }>
  onTimeSelect: (start: Date, end: Date) => void
  onEntryClick?: (entryId: string) => void
  /** User's timezone for rendering entry blocks and labels (default: Europe/Skopje) */
  userTimezone?: string
}

/** Format duration in milliseconds as H:MM:SS or 0:00:00 */
function formatDurationMs(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

const BLOCK_MINUTES = 15
/** Height per 15-min block (compact Figma-style grid) */
const BLOCK_MIN_HEIGHT_PX = 28
const HOUR_ROW_MIN_HEIGHT_PX = BLOCK_MIN_HEIGHT_PX * 4 // 112px
/** Minimum height for entry bars so very short entries stay visible and clickable */
const ENTRY_MIN_HEIGHT_PX = 4
/** Pixels per hour (used for proportional entry height: 1 hour = this many px) */
const PX_PER_HOUR = HOUR_ROW_MIN_HEIGHT_PX
/** Hour row to show at top on initial load (user can scroll to 00:00–05:00 or later) */
const DEFAULT_SCROLL_TO_HOUR = 6
const HOURS = Array.from({ length: 24 }, (_, i) => i)

export function CalendarGrid({ date, view, entries, onTimeSelect, onEntryClick, userTimezone = DEFAULT_TIMEZONE }: CalendarGridProps) {
  const [selectedRange, setSelectedRange] = useState<{ start: number; end: number } | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [currentTime, setCurrentTime] = useState(new Date())
  const gridRef = useRef<HTMLDivElement>(null)
  const hoverStyleRef = useRef<HTMLStyleElement>(null)
  const hoverClearTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const setHoverEntry = (id: string | null) => {
    if (hoverClearTimeoutRef.current) {
      clearTimeout(hoverClearTimeoutRef.current)
      hoverClearTimeoutRef.current = null
    }
    if (!gridRef.current || !hoverStyleRef.current) return
    if (id) {
      gridRef.current.setAttribute('data-hovered-entry-id', id)
      // Subtle hover: slightly lighter primary (no accent = no dark→white flash)
      hoverStyleRef.current.textContent = `[data-hovered-entry-id="${id}"] [data-entry-id="${id}"] { background-color: color-mix(in srgb, hsl(var(--primary)) 70%, white); }`
    } else {
      gridRef.current.removeAttribute('data-hovered-entry-id')
      hoverStyleRef.current.textContent = ''
    }
  }

  const scheduleClearHover = () => {
    hoverClearTimeoutRef.current = setTimeout(() => setHoverEntry(null), 0)
  }

  // Update current time every minute
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(new Date())
    }, 60000) // Update every minute

    return () => clearInterval(interval)
  }, [])

  // Scroll so 6am is at the top by default when view/date changes (user can still scroll earlier/later)
  useEffect(() => {
    const el = gridRef.current
    if (!el) return
    const scrollTop = DEFAULT_SCROLL_TO_HOUR * HOUR_ROW_MIN_HEIGHT_PX
    let raf2 = 0
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        el.scrollTop = scrollTop
      })
    })
    return () => {
      cancelAnimationFrame(raf1)
      if (raf2) cancelAnimationFrame(raf2)
    }
  }, [date, view])

  const getDateFromBlock = (blockIndex: number, day: Date): Date => {
    const dayStartUTC = getDayBoundsInUTC(day, userTimezone).start
    return addMinutes(dayStartUTC, blockIndex * BLOCK_MINUTES)
  }

  const [selectedDay, setSelectedDay] = useState<number>(0)

  const handleMouseDown = (blockIndex: number, dayIdx: number) => {
    setIsDragging(true)
    setSelectedDay(dayIdx)
    setSelectedRange({ start: blockIndex, end: blockIndex })
  }

  const handleMouseMove = (blockIndex: number, dayIdx: number) => {
    if (!isDragging || !selectedRange || dayIdx !== selectedDay) return

    const newEnd = blockIndex
    setSelectedRange({
      start: Math.min(selectedRange.start, newEnd),
      end: Math.max(selectedRange.start, newEnd),
    })
  }

  const handleMouseUp = () => {
    if (!isDragging || !selectedRange) return

    const day = days[selectedDay]
    const startDate = getDateFromBlock(selectedRange.start, day)
    const endDate = addMinutes(getDateFromBlock(selectedRange.end, day), BLOCK_MINUTES)

    if (startDate < endDate) {
      onTimeSelect(startDate, endDate)
    }

    setIsDragging(false)
    setSelectedRange(null)
  }

  /** Proportional position and height in px for an entry on a given day (1 hour = PX_PER_HOUR). For running entries, pass `now` so the box end stays aligned with the current-time line. */
  const getEntryPositionPx = (
    entry: { start_at: string; end_at: string | null },
    day: Date,
    tz: string,
    now?: Date
  ): { topPx: number; heightPx: number; continuesFromPrevious: boolean; continuesToNext: boolean } | null => {
    const start = new Date(entry.start_at)
    const end = entry.end_at ? new Date(entry.end_at) : (now ?? new Date())
    const { start: dayStartUTC, end: dayEndUTC } = getDayBoundsInUTC(day, tz)
    if (end.getTime() < dayStartUTC.getTime() || start.getTime() > dayEndUTC.getTime()) return null
    const continuesFromPrevious = start.getTime() < dayStartUTC.getTime()
    const continuesToNext = end.getTime() > dayEndUTC.getTime()
    const entryStartInDay = continuesFromPrevious ? dayStartUTC : start
    const entryEndInDay = continuesToNext ? dayEndUTC : end
    const msPerHour = 60 * 60 * 1000
    const topPx = ((entryStartInDay.getTime() - dayStartUTC.getTime()) / msPerHour) * PX_PER_HOUR
    const durationPx = ((entryEndInDay.getTime() - entryStartInDay.getTime()) / msPerHour) * PX_PER_HOUR
    const heightPx = Math.max(ENTRY_MIN_HEIGHT_PX, Math.round(durationPx))
    return { topPx: Math.round(topPx), heightPx, continuesFromPrevious, continuesToNext }
  }

  const days: Date[] = useMemo(
    () =>
      view === 'week'
        ? Array.from({ length: 7 }, (_, i) => {
            const weekStart = startOfWeek(date, { weekStartsOn: 1 })
            return addMinutes(weekStart, i * 24 * 60)
          })
        : view === '5day'
          ? Array.from({ length: 5 }, (_, i) => {
              const weekStart = startOfWeek(date, { weekStartsOn: 1 })
              return addMinutes(weekStart, i * 24 * 60)
            })
          : [date],
    [date, view]
  )

  const dayTotalsMs = useMemo(() => {
    const totals: number[] = days.map(() => 0)
    entries.forEach((entry) => {
      const start = new Date(entry.start_at)
      const end = entry.end_at ? new Date(entry.end_at) : currentTime
      days.forEach((day, dayIdx) => {
        const { start: dayStartUTC, end: dayEndUTC } = getDayBoundsInUTC(day, userTimezone)
        if (end.getTime() <= dayStartUTC.getTime() || start.getTime() >= dayEndUTC.getTime()) return
        const overlapStart = start.getTime() > dayStartUTC.getTime() ? start.getTime() : dayStartUTC.getTime()
        const overlapEnd = end.getTime() < dayEndUTC.getTime() ? end.getTime() : dayEndUTC.getTime()
        totals[dayIdx] += overlapEnd - overlapStart
      })
    })
    return totals
  }, [entries, days, userTimezone, currentTime])

  /** Assign overlapping segments to columns so they render side-by-side; add widthPercent and leftPercent. */
  const assignOverlapColumns = (segments: Array<Omit<EntrySegment, 'widthPercent' | 'leftPercent'>>): EntrySegment[] => {
    if (segments.length === 0) return []
    const byStart = [...segments].sort((a, b) => a.topPx - b.topPx)
    const columnEndPx: number[] = []
    const columnIndexBySegment = new Map<string, number>()
    for (const seg of byStart) {
      let col = 0
      while (col < columnEndPx.length && columnEndPx[col] > seg.topPx) col++
      if (col === columnEndPx.length) columnEndPx.push(0)
      columnEndPx[col] = seg.topPx + seg.heightPx
      columnIndexBySegment.set(seg.entry.id, col)
    }
    const numCols = columnEndPx.length
    // Small gap between overlapping entries
    const GAP_PERCENT = 0.75
    const widthPercent = numCols > 1 ? (100 - GAP_PERCENT * (numCols - 1)) / numCols : 100
    return segments.map((seg) => {
      const colIndex = columnIndexBySegment.get(seg.entry.id) ?? 0
      return {
        ...seg,
        widthPercent,
        leftPercent: numCols > 1
          ? colIndex * (widthPercent + GAP_PERCENT)
          : 0,
      }
    })
  }

  /** Per-day list of entry segments with proportional top/height and overlap columns for overlay rendering. Depends on currentTime so running timer box height recomputes every minute. */
  const entrySegmentsByDay = useMemo(() => {
    return days.map((day) => {
      const raw = entries
        .map((entry) => {
          const pos = getEntryPositionPx(entry, day, userTimezone, currentTime)
          if (!pos) return null
          return { entry, ...pos }
        })
        .filter((x): x is NonNullable<typeof x> => x != null)
      return assignOverlapColumns(raw)
    })
  }, [days, entries, userTimezone, currentTime])

  // Calculate current time line position for today
  const getCurrentTimeLinePosition = (day: Date): number | null => {
    // Check if this day is today in user's timezone by comparing date strings
    const dayStr = formatDateInTimezone(day, 'yyyy-MM-dd', userTimezone)
    const todayStr = formatDateInTimezone(currentTime, 'yyyy-MM-dd', userTimezone)
    
    if (dayStr !== todayStr) return null

    // Extract hours and minutes from current time in user's timezone
    const hours = parseInt(formatDateInTimezone(currentTime, 'HH', userTimezone), 10)
    const minutes = parseInt(formatDateInTimezone(currentTime, 'mm', userTimezone), 10)
    
    // Total minutes since start of day in user's timezone
    const minutesSinceDayStart = hours * 60 + minutes

    // Position in pixels: fractional blocks × block height (no double-counting)
    const blockHeight = BLOCK_MIN_HEIGHT_PX
    const position = (minutesSinceDayStart / BLOCK_MINUTES) * blockHeight

    return Math.max(0, Math.min(position, 96 * blockHeight)) // Clamp to grid bounds (24 hours * 4 blocks)
  }

  return (
    <div className="h-full min-h-0 flex flex-col border rounded-lg overflow-hidden">
      {/* Fixed header row: day columns only (no borders, content centered) */}
      <div
        className="grid shrink-0 bg-card border-b"
        style={{ gridTemplateColumns: `auto repeat(${days.length}, 1fr)` }}
      >
        <div className="min-w-[4.5rem]" aria-hidden />
        {days.map((day, dayIdx) => (
          <div
            key={dayIdx}
            className="px-2 py-2 flex flex-col items-center justify-center text-center"
          >
            <div className="font-extrabold text-foreground text-lg">
              {formatDateInTimezone(day, 'd', userTimezone)}{' '}
              <span className="text-muted-foreground font-bold uppercase text-base">
                {formatDateInTimezone(day, 'EEE', userTimezone)}
              </span>
            </div>
            <div className="text-xs font-mono text-muted-foreground mt-0.5 tabular-nums">
              {formatDurationMs(dayTotalsMs[dayIdx] ?? 0)}
            </div>
          </div>
        ))}
      </div>

      <style ref={hoverStyleRef} aria-hidden />
      {/* Scrollable time grid */}
      <div
        ref={gridRef}
        className="flex-1 min-h-0 overflow-auto overscroll-contain"
        onMouseUp={handleMouseUp}
        onMouseLeave={(e) => {
          handleMouseUp()
          const target = e.relatedTarget as Node | null
          if (!target || !e.currentTarget.contains(target)) setHoverEntry(null)
        }}
      >
        <div className="grid grid-cols-[auto_1fr]">
          {/* Time labels: one row per hour; always show hour separator so grid structure is visible */}
          <div className="border-r bg-card">
            {HOURS.map((hour) => {
              const refDay = days[0]
              const dayStart = getDayBoundsInUTC(refDay, userTimezone).start
              const atHour = new Date(dayStart.getTime() + hour * 60 * 60 * 1000)
              return (
                <div
                  key={hour}
                  className="relative flex items-start justify-center px-2 text-xs text-muted-foreground shrink-0"
                  style={{ minHeight: HOUR_ROW_MIN_HEIGHT_PX, height: HOUR_ROW_MIN_HEIGHT_PX }}
                >
                  <span className="-translate-y-1/2 relative z-10 text-sm font-semibold">{formatDateInTimezone(atHour, 'hh:mm a', userTimezone)}</span>
                </div>
              )
            })}
          </div>

          {/* Calendar grid (hour rows only; no per-column header) */}
          <div className="grid" style={{ gridTemplateColumns: `repeat(${days.length}, 1fr)` }}>
            {days.map((day, dayIdx) => (
              <div key={dayIdx} className="border-l">
                <div className="relative">
                {/* Current time line - only show for today */}
                {(() => {
                  const linePosition = getCurrentTimeLinePosition(day)
                  if (linePosition === null) return null
                  return (
                    <div
                      className="absolute left-0 right-0 z-20 pointer-events-none bg-destructive"
                      style={{
                        top: `${linePosition}px`,
                        height: '2px',
                      }}
                    >
                      <div className="absolute left-0 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-destructive -translate-x-1/2" />
                    </div>
                  )
                })()}
                {HOURS.map((hour) => (
                  <div
                    key={hour}
                    className="flex flex-col shrink-0 relative"
                    style={{ minHeight: HOUR_ROW_MIN_HEIGHT_PX, height: HOUR_ROW_MIN_HEIGHT_PX }}
                  >
                    {Array.from({ length: 4 }, (_, quarter) => {
                      const blockIndex = hour * 4 + quarter
                      const isSelected =
                        selectedRange &&
                        selectedDay === dayIdx &&
                        blockIndex >= selectedRange.start &&
                        blockIndex <= selectedRange.end

                      // Blocks are used only for empty-cell selection/hover; entries are drawn in the overlay
                      return (
                        <div
                          key={quarter}
                          className={cn(
                            'flex-1 min-h-[28px] cursor-pointer touch-manipulation flex items-stretch relative border-b-0',
                            'hover:bg-accent',
                            'active:bg-primary/30',
                            isSelected && 'bg-primary/20'
                          )}
                          style={{ touchAction: 'none', minHeight: BLOCK_MIN_HEIGHT_PX }}
                          onMouseDown={() => handleMouseDown(blockIndex, dayIdx)}
                          onMouseMove={() => handleMouseMove(blockIndex, dayIdx)}
                          onTouchStart={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            handleMouseDown(blockIndex, dayIdx)
                          }}
                          onTouchMove={(e) => {
                            if (isDragging) {
                              e.preventDefault()
                              e.stopPropagation()
                              const touch = e.touches[0]
                              const element = document.elementFromPoint(touch.clientX, touch.clientY)
                              if (element) {
                                const rect = element.getBoundingClientRect()
                                const relativeY = touch.clientY - rect.top
                                const blockHeight = Math.max(rect.height / 4, BLOCK_MIN_HEIGHT_PX)
                                const quarterInBlock = Math.floor(relativeY / blockHeight)
                                const newBlockIndex = hour * 4 + Math.min(3, Math.max(0, quarterInBlock))
                                handleMouseMove(newBlockIndex, dayIdx)
                              }
                            }
                          }}
                          onTouchEnd={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            handleMouseUp()
                          }}
                        />
                      )
                    })}
                    {/* Hour separator: always show so grid structure (hours and 15-min blocks) is visible */}
                    <div
                      className="absolute left-0 right-0 bottom-0 h-px bg-border pointer-events-none z-0"
                      aria-hidden
                    />
                  </div>
                ))}
                {/* Proportional entry overlay: one bar per entry segment; overlapping entries get side-by-side width/left */}
                <div className="absolute inset-0 pointer-events-none z-10" aria-hidden>
                  {entrySegmentsByDay[dayIdx]?.map((seg) => (
                    <div
                      key={`${seg.entry.id}-${dayIdx}`}
                      data-entry-id={seg.entry.id}
                      aria-label={[
                        seg.continuesFromPrevious && 'Continued from previous day',
                        seg.continuesToNext && 'Continues to next day',
                        seg.entry.description,
                      ]
                        .filter(Boolean)
                        .join('. ')}
                      className={cn(
                        'absolute rounded-md bg-primary text-primary-foreground z-10 cursor-pointer touch-manipulation flex flex-col overflow-hidden',
                        seg.continuesFromPrevious && 'border-l-2 border-l-primary'
                      )}
                      style={{
                        top: `${seg.topPx}px`,
                        height: `${seg.heightPx}px`,
                        minHeight: ENTRY_MIN_HEIGHT_PX,
                        left: `${seg.leftPercent}%`,
                        width: `${seg.widthPercent}%`,
                        pointerEvents: 'auto',
                      }}
                      title={seg.entry.description}
                      onMouseEnter={() => setHoverEntry(seg.entry.id)}
                      onMouseLeave={() => scheduleClearHover()}
                      onMouseDown={(e) => {
                        if (onEntryClick) {
                          e.stopPropagation()
                          onEntryClick(seg.entry.id)
                        }
                      }}
                      onTouchStart={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        if (onEntryClick) onEntryClick(seg.entry.id)
                      }}
                    >
                      <span
                        className="px-1.5 py-0.5 text-[10px] font-medium pointer-events-none"
                        style={{
                          display: '-webkit-box',
                          WebkitLineClamp: Math.max(1, Math.floor((seg.heightPx - 4) / 14)), // ~14px per line (10px text + 4px line-height)
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          wordBreak: 'break-word',
                          overflowWrap: 'break-word',
                          textOverflow: 'ellipsis',
                          lineHeight: '1.2',
                        }}
                      >
                        {seg.entry.description}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      </div>
    </div>
  )
}
