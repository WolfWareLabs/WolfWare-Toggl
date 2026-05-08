import { supabase } from '@/lib/supabase'
import type { TimeEntryWithRelations } from '@/types'

export interface ExportOptions {
  startDate: string
  endDate: string
  userId?: string | null
  departmentId?: string | null
  isAdmin?: boolean
  language?: string
}

const ADMIN_EXPORT_FILTER_ERROR =
  'Select at least one user or one department to export.'

export const exportService = {
  async exportCSV(options: ExportOptions): Promise<void> {
    if (options.isAdmin && options.userId == null && options.departmentId == null) {
      throw new Error(ADMIN_EXPORT_FILTER_ERROR)
    }
    let query = supabase
      .from('time_entries')
      .select(`
        *,
        profiles:user_id (first_name, last_name, email),
        departments:department_id (name)
      `)
      .gte('start_at', options.startDate)
      .lte('start_at', options.endDate)
      .not('end_at', 'is', null)

    if (options.userId) {
      query = query.eq('user_id', options.userId)
    }

    if (options.departmentId) {
      query = query.eq('department_id', options.departmentId)
    }

    const { data, error } = await query

    if (error) {
      throw new Error(error.message)
    }

    if (!data || data.length === 0) {
      throw new Error('No data to export')
    }

    const entries = data as TimeEntryWithRelations[]

    // Create CSV content
    const headers = [
      'User Name',
      'User Email',
      'Fallback Label',
      'Created At',
      'Description',
      'Company',
      'Start Time',
      'End Time',
      'Duration (hours)',
    ]

    const entryToRow = (entry: TimeEntryWithRelations): string[] => {
      const start = new Date(entry.start_at)
      const end = entry.end_at ? new Date(entry.end_at) : new Date()
      const hours = (end.getTime() - start.getTime()) / (1000 * 60 * 60)
      return [
        `${entry.profiles?.first_name || ''} ${entry.profiles?.last_name || ''}`.trim(),
        entry.profiles?.email || '',
        entry.fallback_work_label || '',
        entry.created_at,
        entry.description,
        entry.departments?.name || '',
        entry.start_at,
        entry.end_at || '',
        hours.toFixed(2),
      ]
    }

    const formatRow = (row: string[]): string =>
      row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')

    // Group by company when viewing a single user across all companies
    const isUserAllCompanies = !options.departmentId && (!options.isAdmin || options.userId != null)

    let csvContent: string
    if (isUserAllCompanies) {
      // Compute total hours across all entries
      const totalHours = entries.reduce((sum, entry) => {
        const s = new Date(entry.start_at)
        const e = entry.end_at ? new Date(entry.end_at) : new Date()
        return sum + (e.getTime() - s.getTime()) / (1000 * 60 * 60)
      }, 0)

      // Group entries by company
      const byCompany = new Map<string, { entries: TimeEntryWithRelations[]; subtotal: number }>()
      for (const entry of entries) {
        const companyName = entry.departments?.name || entry.fallback_work_label || 'No Company'
        if (!byCompany.has(companyName)) {
          byCompany.set(companyName, { entries: [], subtotal: 0 })
        }
        const g = byCompany.get(companyName)!
        g.entries.push(entry)
        const s = new Date(entry.start_at)
        const e = entry.end_at ? new Date(entry.end_at) : new Date()
        g.subtotal += (e.getTime() - s.getTime()) / (1000 * 60 * 60)
      }

      // Sort groups by total hours descending
      const sortedGroups = Array.from(byCompany.entries()).sort((a, b) => b[1].subtotal - a[1].subtotal)

      const csvLines: string[] = [headers.join(',')]
      for (const [companyName, group] of sortedGroups) {
        const pct = totalHours > 0 ? ((group.subtotal / totalHours) * 100).toFixed(1) : '0.0'
        // Section header row
        csvLines.push(formatRow([`--- ${companyName} (${pct}%) ---`, '', '', '', '', '', '', '', '']))
        // Entries for this group
        for (const entry of group.entries) {
          csvLines.push(formatRow(entryToRow(entry)))
        }
        // Subtotal row
        csvLines.push(formatRow([`Subtotal: ${companyName}`, '', '', '', '', '', '', '', group.subtotal.toFixed(2)]))
        // Empty separator row
        csvLines.push('')
      }
      // Grand total row
      csvLines.push(formatRow(['TOTAL', '', '', '', '', '', '', '', totalHours.toFixed(2)]))
      csvContent = csvLines.join('\n')
    } else {
      const rows = entries.map(entryToRow)
      csvContent = [
        headers.join(','),
        ...rows.map(formatRow),
      ].join('\n')
    }

    // Download CSV
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    link.setAttribute('href', url)
    link.setAttribute('download', `time-entries-${options.startDate}-${options.endDate}.csv`)
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  },

  async exportPDF(options: ExportOptions): Promise<void> {
    if (options.isAdmin && options.userId == null && options.departmentId == null) {
      throw new Error(ADMIN_EXPORT_FILTER_ERROR)
    }
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        throw new Error('Not authenticated')
      }

      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
      const response = await fetch(`${supabaseUrl}/functions/v1/export-pdf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(options),
      })

      if (!response.ok) {
        const errBody = await response.text()
        let msg = 'Failed to generate PDF'
        try {
          const o = JSON.parse(errBody) as { error?: string }
          if (o?.error) msg = o.error
        } catch {
          if (errBody) msg = errBody.substring(0, 200)
        }
        throw new Error(msg)
      }

      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      const filePrefix = options.language === 'mk' ? 'vremenski-zapisi' : 'time-entries'
      link.download = `${filePrefix}-${options.startDate}-${options.endDate}.pdf`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    } catch (error) {
      throw error instanceof Error ? error : new Error('Failed to export PDF')
    }
  },
}
