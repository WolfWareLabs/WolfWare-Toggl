import { CalendarView } from '@/components/calendar/CalendarView'

export function Calendar() {
  return (
    <div className="flex-1 min-h-0 flex flex-col p-6 bg-background">
      <div className="w-full flex flex-col flex-1 min-h-0">
        <CalendarView />
      </div>
    </div>
  )
}
