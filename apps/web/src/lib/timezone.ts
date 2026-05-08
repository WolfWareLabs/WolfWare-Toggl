import { format, parseISO, startOfDay, endOfDay } from 'date-fns'
import { formatInTimeZone, toZonedTime, fromZonedTime } from 'date-fns-tz'

/** Default timezone when user profile has none (matches DB default) */
export const DEFAULT_TIMEZONE = 'Europe/Skopje'

/**
 * Convert a UTC date string to user's timezone for display
 */
export function toUserTimezone(dateString: string, userTimezone: string): Date {
  return toZonedTime(parseISO(dateString), userTimezone)
}

/**
 * Convert a date from user's timezone to UTC for storage
 */
export function fromUserTimezone(date: Date, userTimezone: string): Date {
  return fromZonedTime(date, userTimezone)
}

/**
 * Format a UTC date string in user's timezone
 */
export function formatInUserTimezone(
  dateString: string,
  formatStr: string,
  userTimezone: string
): string {
  return formatInTimeZone(parseISO(dateString), userTimezone, formatStr)
}

/**
 * Format a Date object in user's timezone
 */
export function formatDateInTimezone(
  date: Date,
  formatStr: string,
  userTimezone: string
): string {
  return formatInTimeZone(date, userTimezone, formatStr)
}

/**
 * Get current time in user's timezone
 */
export function getCurrentTimeInTimezone(userTimezone: string): Date {
  return toZonedTime(new Date(), userTimezone)
}

/**
 * Convert a time string (HH:mm) in user's timezone to UTC Date
 * Used for time input fields
 */
export function timeStringToUTC(
  timeString: string,
  date: Date,
  userTimezone: string
): Date {
  const [hours, minutes] = timeString.split(':').map(Number)
  const localDate = new Date(date)
  localDate.setHours(hours, minutes, 0, 0)
  return fromUserTimezone(localDate, userTimezone)
}

/**
 * Convert a UTC Date to time string (HH:mm) in user's timezone
 * Used for time input fields
 */
export function utcToTimeString(date: Date, userTimezone: string): string {
  const zonedDate = toZonedTime(date, userTimezone)
  return format(zonedDate, 'HH:mm')
}

/**
 * Return UTC start and end of a calendar day in the user's timezone.
 * Used for calendar grids and entry-over-day overlap.
 */
export function getDayBoundsInUTC(
  day: Date,
  userTimezone: string
): { start: Date; end: Date } {
  const zoned = toZonedTime(day, userTimezone)
  const start = fromZonedTime(startOfDay(zoned), userTimezone)
  const end = fromZonedTime(endOfDay(zoned), userTimezone)
  return {
    start,
    end,
  }
}
