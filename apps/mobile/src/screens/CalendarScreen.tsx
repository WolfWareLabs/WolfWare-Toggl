import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
  RefreshControl,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import {
  startOfWeek,
  endOfWeek,
  addWeeks,
  subWeeks,
  format,
  isSameDay,
  eachDayOfInterval,
  parseISO,
  differenceInMinutes,
  startOfDay,
  isToday,
} from 'date-fns'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { createTimeEntriesService, createDepartmentsService, type TimeEntry, type Department } from '@galop/shared'
import { supabase } from '../lib/supabase'
import { colors, typography, spacing, radius } from '../theme'

const timeEntriesService = createTimeEntriesService(supabase)
const departmentsService = createDepartmentsService(supabase)

const HOUR_HEIGHT = 60
const FIRST_HOUR = 6 // 06:00 AM
const LAST_HOUR = 23 // 11:00 PM
const TOTAL_HOURS = LAST_HOUR - FIRST_HOUR + 1
const DAY_LABELS = ['M', 'T', 'W', 'T', 'F'] as const
const SCREEN_WIDTH = Dimensions.get('window').width

export function CalendarScreen() {
  const queryClient = useQueryClient()
  const scrollRef = useRef<ScrollView>(null)

  // State
  const [currentWeekStart, setCurrentWeekStart] = useState(() =>
    startOfWeek(new Date(), { weekStartsOn: 1 })
  )
  const [selectedDay, setSelectedDay] = useState(new Date())
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string | null>(null)
  const [showDeptPicker, setShowDeptPicker] = useState(false)

  // Derive weekdays (Mon-Fri)
  const weekDays = useMemo(() => {
    const weekEnd = endOfWeek(currentWeekStart, { weekStartsOn: 1 })
    return eachDayOfInterval({ start: currentWeekStart, end: weekEnd }).slice(0, 5)
  }, [currentWeekStart])

  // Fetch time entries for the week
  const { data: allEntries = [], isLoading: entriesLoading, refetch } = useQuery({
    queryKey: ['timeEntries', currentWeekStart.toISOString()],
    queryFn: async () => {
      const result = await timeEntriesService.getByUser()
      return result.data
    },
  })

  // Fetch departments
  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => {
      const result = await departmentsService.getAll()
      return result.data
    },
  })

  // Fetch running timer
  const { data: runningTimer } = useQuery({
    queryKey: ['runningTimer'],
    queryFn: async () => {
      const result = await timeEntriesService.getRunningTimer()
      return result.data
    },
    refetchInterval: 10000, // Refresh every 10s to update running timer
  })

  // Start timer mutation
  const startTimerMutation = useMutation({
    mutationFn: async () => {
      const entry = await timeEntriesService.create({
        description: '',
        start_at: new Date().toISOString(),
        department_id: selectedDepartmentId,
      })
      return entry.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['runningTimer'] })
      queryClient.invalidateQueries({ queryKey: ['timeEntries'] })
    },
  })

  // Stop timer mutation
  const stopTimerMutation = useMutation({
    mutationFn: async (entryId: string) => {
      return timeEntriesService.stopTimer(entryId)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['runningTimer'] })
      queryClient.invalidateQueries({ queryKey: ['timeEntries'] })
    },
  })

  // Filter entries for selected day and optionally by department
  const dayEntries = useMemo(() => {
    return allEntries.filter((entry) => {
      const entryDate = parseISO(entry.start_at)
      const matchesDay = isSameDay(entryDate, selectedDay)
      const matchesDept = !selectedDepartmentId || entry.department_id === selectedDepartmentId
      return matchesDay && matchesDept
    })
  }, [allEntries, selectedDay, selectedDepartmentId])

  // Navigate weeks
  const goToPrevWeek = useCallback(() => {
    setCurrentWeekStart((prev) => subWeeks(prev, 1))
  }, [])

  const goToNextWeek = useCallback(() => {
    setCurrentWeekStart((prev) => addWeeks(prev, 1))
  }, [])

  // When week changes, select Monday of that week (or today if in current week)
  useEffect(() => {
    const now = new Date()
    const weekEnd = endOfWeek(currentWeekStart, { weekStartsOn: 1 })
    if (now >= currentWeekStart && now <= weekEnd) {
      setSelectedDay(now)
    } else {
      setSelectedDay(currentWeekStart)
    }
  }, [currentWeekStart])

  // Scroll to 06:00 AM on mount
  useEffect(() => {
    setTimeout(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: false })
    }, 100)
  }, [])

  const handleToggleTimer = useCallback(() => {
    if (runningTimer) {
      stopTimerMutation.mutate(runningTimer.id)
    } else {
      startTimerMutation.mutate()
    }
  }, [runningTimer, stopTimerMutation, startTimerMutation])

  const selectedDepartment = departments.find((d) => d.id === selectedDepartmentId)

  const isTimerMutating = startTimerMutation.isPending || stopTimerMutation.isPending

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.screenTitle}>Calendar</Text>

          {/* Department / Project picker */}
          <TouchableOpacity
            style={styles.projectPicker}
            onPress={() => setShowDeptPicker(!showDeptPicker)}
            activeOpacity={0.7}
          >
            <Text style={styles.projectPickerText} numberOfLines={1}>
              {selectedDepartment?.name || 'Project'}
            </Text>
            <Ionicons
              name="chevron-down"
              size={16}
              color={colors.primary}
              style={styles.projectChevron}
            />
          </TouchableOpacity>
        </View>

        {/* Department dropdown */}
        {showDeptPicker && (
          <View style={styles.deptDropdown}>
            <TouchableOpacity
              style={styles.deptOption}
              onPress={() => {
                setSelectedDepartmentId(null)
                setShowDeptPicker(false)
              }}
            >
              <Text
                style={[
                  styles.deptOptionText,
                  !selectedDepartmentId && styles.deptOptionSelected,
                ]}
              >
                All Projects
              </Text>
            </TouchableOpacity>
            {departments.map((dept) => (
              <TouchableOpacity
                key={dept.id}
                style={styles.deptOption}
                onPress={() => {
                  setSelectedDepartmentId(dept.id)
                  setShowDeptPicker(false)
                }}
              >
                <Text
                  style={[
                    styles.deptOptionText,
                    selectedDepartmentId === dept.id && styles.deptOptionSelected,
                  ]}
                >
                  {dept.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Week day selector */}
        <View style={styles.weekSelector}>
          <TouchableOpacity onPress={goToPrevWeek} hitSlop={12} style={styles.weekArrow}>
            <Ionicons name="chevron-back" size={20} color={colors.primary} />
          </TouchableOpacity>

          {weekDays.map((day, i) => {
            const isSelected = isSameDay(day, selectedDay)
            const isTodayDate = isToday(day)
            return (
              <TouchableOpacity
                key={i}
                style={styles.dayColumn}
                onPress={() => setSelectedDay(day)}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.dayLetter,
                    isSelected && styles.dayLetterSelected,
                  ]}
                >
                  {DAY_LABELS[i]}
                </Text>
                <View
                  style={[
                    styles.dayNumberCircle,
                    isSelected && styles.dayNumberCircleSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayNumber,
                      isSelected && styles.dayNumberSelected,
                    ]}
                  >
                    {format(day, 'd')}
                  </Text>
                </View>
              </TouchableOpacity>
            )
          })}

          <TouchableOpacity onPress={goToNextWeek} hitSlop={12} style={styles.weekArrow}>
            <Ionicons name="chevron-forward" size={20} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {/* Hourly grid */}
        <ScrollView
          ref={scrollRef}
          style={styles.grid}
          contentContainerStyle={styles.gridContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={entriesLoading}
              onRefresh={() => refetch()}
              tintColor={colors.primary}
            />
          }
        >
          {Array.from({ length: TOTAL_HOURS }, (_, i) => {
            const hour = FIRST_HOUR + i
            const hourLabel = hour === 0
              ? '12:00 AM'
              : hour < 12
                ? `${String(hour).padStart(2, '0')}:00 AM`
                : hour === 12
                  ? '12:00 PM'
                  : `${String(hour - 12).padStart(2, '0')}:00 PM`

            return (
              <View key={hour} style={styles.hourRow}>
                <Text style={styles.hourLabel}>{hourLabel}</Text>
                <View style={styles.hourLine} />

                {/* Render entries that start in this hour */}
                {dayEntries
                  .filter((entry) => {
                    const entryHour = parseISO(entry.start_at).getHours()
                    return entryHour === hour
                  })
                  .map((entry) => {
                    const start = parseISO(entry.start_at)
                    const end = entry.end_at ? parseISO(entry.end_at) : new Date()
                    const minuteOffset = start.getMinutes()
                    const durationMin = Math.max(differenceInMinutes(end, start), 15)
                    const top = (minuteOffset / 60) * HOUR_HEIGHT
                    const height = Math.max((durationMin / 60) * HOUR_HEIGHT, 20)

                    return (
                      <View
                        key={entry.id}
                        style={[
                          styles.entryBlock,
                          {
                            top: top,
                            height: height,
                            left: 76,
                            right: 8,
                          },
                        ]}
                      >
                        <Text style={styles.entryText} numberOfLines={1}>
                          {entry.description || 'No description'}
                        </Text>
                        <Text style={styles.entryTime}>
                          {format(start, 'HH:mm')} - {entry.end_at ? format(end, 'HH:mm') : 'now'}
                        </Text>
                      </View>
                    )
                  })}
              </View>
            )
          })}
        </ScrollView>

        {/* FAB — Play / Stop timer */}
        <TouchableOpacity
          style={[styles.fab, isTimerMutating && styles.fabDisabled]}
          onPress={handleToggleTimer}
          disabled={isTimerMutating}
          activeOpacity={0.85}
        >
          {isTimerMutating ? (
            <ActivityIndicator color={colors.white} size="small" />
          ) : (
            <Ionicons
              name={runningTimer ? 'stop' : 'play'}
              size={28}
              color={colors.white}
              style={runningTimer ? undefined : { marginLeft: 3 }}
            />
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
  },

  /* Header */
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  screenTitle: {
    ...typography.screenTitle,
    color: colors.primary,
  },
  projectPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: 140,
  },
  projectPickerText: {
    ...typography.label,
    fontWeight: '600',
    color: colors.primary,
    marginRight: 4,
  },
  projectChevron: {
    marginLeft: 2,
  },

  /* Department dropdown */
  deptDropdown: {
    position: 'absolute',
    top: 100,
    right: spacing.lg,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.separator,
    paddingVertical: 4,
    minWidth: 160,
    zIndex: 100,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  deptOption: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  deptOptionText: {
    ...typography.label,
    color: colors.primary,
  },
  deptOptionSelected: {
    fontWeight: '700',
  },

  /* Week selector */
  weekSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.separator,
  },
  weekArrow: {
    padding: spacing.xs,
  },
  dayColumn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  dayLetter: {
    ...typography.dayLetter,
    color: colors.primary,
    marginBottom: 4,
  },
  dayLetterSelected: {
    color: colors.primary,
  },
  dayNumberCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumberCircleSelected: {
    backgroundColor: colors.primary,
  },
  dayNumber: {
    ...typography.dayNumber,
    color: colors.primary,
  },
  dayNumberSelected: {
    color: colors.white,
  },

  /* Hourly grid */
  grid: {
    flex: 1,
  },
  gridContent: {
    paddingBottom: 80,
  },
  hourRow: {
    height: HOUR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'flex-start',
    position: 'relative',
  },
  hourLabel: {
    ...typography.timeSlot,
    color: colors.muted,
    width: 70,
    textAlign: 'right',
    paddingRight: spacing.sm,
    paddingTop: 2,
  },
  hourLine: {
    flex: 1,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.separator,
    marginTop: 10,
  },

  /* Time entry block */
  entryBlock: {
    position: 'absolute',
    backgroundColor: colors.primary,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  entryText: {
    ...typography.caption,
    color: colors.white,
    fontWeight: '600',
  },
  entryTime: {
    ...typography.caption,
    color: 'rgba(255,255,255,0.7)',
    marginTop: 1,
  },

  /* FAB */
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  fabDisabled: {
    opacity: 0.7,
  },
})
