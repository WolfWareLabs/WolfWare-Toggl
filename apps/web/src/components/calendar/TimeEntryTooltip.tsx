import type { TimeEntry } from '@/types'
import { formatInUserTimezone, DEFAULT_TIMEZONE } from '@/lib/timezone'

interface TimeEntryTooltipProps {
  entry: TimeEntry
  onEdit: () => void
  onDelete: () => void
  /** User's timezone for displaying start/end times (default: Europe/Skopje) */
  userTimezone?: string
}

export function TimeEntryTooltip({ entry, onEdit, onDelete, userTimezone = DEFAULT_TIMEZONE }: TimeEntryTooltipProps) {
  const startStr = formatInUserTimezone(entry.start_at, 'HH:mm', userTimezone)
  const endStr = entry.end_at ? formatInUserTimezone(entry.end_at, 'HH:mm', userTimezone) : 'Running'
  const duration =
    (new Date(entry.end_at || Date.now()).getTime() - new Date(entry.start_at).getTime()) / (1000 * 60 * 60)

  return (
    <div className="bg-popover border rounded p-2 shadow-lg min-w-[200px]">
      <div className="text-sm font-medium mb-1">{entry.description}</div>
      <div className="text-xs text-muted-foreground mb-2">
        {startStr} - {endStr}
        <br />
        {duration.toFixed(2)} hours
      </div>
      <div className="flex gap-2">
        <button
          onClick={onEdit}
          className="text-xs text-primary hover:underline"
        >
          Edit
        </button>
        {entry.end_at && (
          <button
            onClick={onDelete}
            className="text-xs text-destructive hover:underline"
          >
            Delete
          </button>
        )}
      </div>
    </div>
  )
}
