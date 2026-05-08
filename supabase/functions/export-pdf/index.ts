import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { PDFDocument, rgb, StandardFonts } from 'https://esm.sh/pdf-lib@1.17.1'
import fontkit from 'https://esm.sh/@pdf-lib/fontkit@1.1.1'

// Noto Sans TTF URLs (supports Cyrillic) — cached at module level for warm Edge Function starts
const NOTO_SANS_REGULAR_URL = 'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io/fonts/NotoSans/full/ttf/NotoSans-Regular.ttf'
const NOTO_SANS_BOLD_URL = 'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io/fonts/NotoSans/full/ttf/NotoSans-Bold.ttf'

let cachedCyrillicFonts: { regular: Uint8Array; bold: Uint8Array } | null = null

async function getCyrillicFonts(): Promise<{ regular: Uint8Array; bold: Uint8Array }> {
  if (cachedCyrillicFonts) return cachedCyrillicFonts
  const [regularRes, boldRes] = await Promise.all([
    fetch(NOTO_SANS_REGULAR_URL),
    fetch(NOTO_SANS_BOLD_URL),
  ])
  if (!regularRes.ok || !boldRes.ok) {
    throw new Error(`Failed to fetch Cyrillic fonts: regular=${regularRes.status}, bold=${boldRes.status}`)
  }
  cachedCyrillicFonts = {
    regular: new Uint8Array(await regularRes.arrayBuffer()),
    bold: new Uint8Array(await boldRes.arrayBuffer()),
  }
  return cachedCyrillicFonts
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface PdfEntry {
  user_id?: string
  start_at: string
  end_at: string | null
  description: string
  fallback_work_label?: string | null
  profiles?: { first_name?: string | null; last_name?: string | null; email?: string } | null
  departments?: { name?: string } | null
}

type SupportedLanguage = 'en' | 'mk'

interface PdfTranslations {
  detailedReport: string
  memberIs: string
  timeEntriesFromTo: (from: string, to: string) => string
  description: string
  duration: string
  timeDate: string
  reportForCompany: (name: string) => string
  email: string
  userTotal: string
  totalHours: string
  company: string
  user: string
  na: string
  unknown: string
  locale: string
  noCompanyLabel: string
  companySubtotal: string
}

const translations: Record<SupportedLanguage, PdfTranslations> = {
  en: {
    detailedReport: 'Detailed report',
    memberIs: 'Member is',
    timeEntriesFromTo: (from, to) => `Time entries from ${from} to ${to}`,
    description: 'Description',
    duration: 'Duration',
    timeDate: 'Time | Date',
    reportForCompany: (name) => `Report for company: ${name}`,
    email: 'Email',
    userTotal: 'User total',
    totalHours: 'Total Hours',
    company: 'Company',
    user: 'User',
    na: 'N/A',
    unknown: 'Unknown',
    locale: 'en-US',
    noCompanyLabel: 'Other / No Company',
    companySubtotal: 'Subtotal',
  },
  mk: {
    detailedReport: 'Детален извештај',
    memberIs: 'Член е',
    timeEntriesFromTo: (from, to) => `Временски записи од ${from} до ${to}`,
    description: 'Опис',
    duration: 'Времетраење',
    timeDate: 'Време | Датум',
    reportForCompany: (name) => `Извештај за компанија: ${name}`,
    email: 'Е-пошта',
    userTotal: 'Вкупно за корисник',
    totalHours: 'Вкупно часови',
    company: 'Компанија',
    user: 'Корисник',
    na: 'Н/А',
    unknown: 'Непознат',
    locale: 'mk-MK',
    noCompanyLabel: 'Останато / Без компанија',
    companySubtotal: 'Подвкупно',
  },
}

function getTranslations(lang?: string): PdfTranslations {
  if (lang === 'mk') return translations.mk
  return translations.en
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    const authHeader = req.headers.get('Authorization') ?? req.headers.get('authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ error: 'Missing or invalid authorization' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!supabaseAnonKey) {
      return new Response(
        JSON.stringify({ error: 'Server configuration error' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: { user }, error: authError } = await authClient.auth.getUser()
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseClient = createClient(supabaseUrl, supabaseServiceKey)
    const { data: profile } = await supabaseClient.from('profiles').select('role').eq('id', user.id).single()
    const isAdmin = profile?.role === 'admin'

    let body: { startDate?: string; endDate?: string; userId?: string; departmentId?: string; language?: string }
    try {
      body = await req.json()
    } catch {
      return new Response(
        JSON.stringify({ error: 'Invalid request body' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    const { startDate, endDate, userId, departmentId, language } = body
    const t = getTranslations(language)
    if (!startDate || !endDate) {
      return new Response(
        JSON.stringify({ error: 'startDate and endDate are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (isAdmin && !userId && !departmentId) {
      return new Response(
        JSON.stringify({ error: 'At least one of user or company filter is required for admin export' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Validate date range (max 3 months)
    const start = new Date(startDate)
    const end = new Date(endDate)
    const monthsDiff = (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24 * 30)

    if (monthsDiff > 3) {
      return new Response(
        JSON.stringify({ error: 'Date range cannot exceed 3 months' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Fetch data: admin uses service role + optional filters; regular user uses auth client so RLS restricts to their entries
    const dataClient = isAdmin ? supabaseClient : authClient
    let query = dataClient
      .from('time_entries')
      .select(`
        *,
        profiles:user_id (first_name, last_name, email),
        departments:department_id (name)
      `)
      .gte('start_at', startDate)
      .lte('start_at', endDate)
      .not('end_at', 'is', null)

    if (isAdmin) {
      if (userId) query = query.eq('user_id', userId)
      if (departmentId) query = query.eq('department_id', departmentId)
    } else {
      query = query.eq('user_id', user.id)
      if (departmentId) query = query.eq('department_id', departmentId)
    }

    const { data: entriesData, error } = await query

    if (error) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const entries = entriesData || []

    // Resolve report context for title/header and table columns
    type ReportType = 'userOnly' | 'companyOnly' | 'userAndCompany'
    let reportType: ReportType
    let userName: string | null = null
    let userEmail: string | null = null
    let companyName: string | null = null

    const effectiveUserId = isAdmin ? userId : user.id

    if (effectiveUserId && departmentId) {
      reportType = 'userAndCompany'
    } else if (departmentId) {
      reportType = 'companyOnly'
    } else {
      reportType = 'userOnly'
    }

    if (departmentId) {
      const { data: dept } = await supabaseClient.from('departments').select('name').eq('id', departmentId).single()
      companyName = dept?.name ?? null
    }

    let firstName: string | null = null
    if (reportType === 'userOnly' || reportType === 'userAndCompany') {
      const { data: prof } = await supabaseClient.from('profiles').select('first_name, last_name, email').eq('id', effectiveUserId!).single()
      userName = prof ? `${prof.first_name ?? ''} ${prof.last_name ?? ''}`.trim() || null : null
      userEmail = prof?.email ?? null
      firstName = prof?.first_name?.trim() ?? null
    }

    const pdfBytes = await generatePDF({
      entries,
      startDate,
      endDate,
      reportType,
      userName,
      userEmail,
      companyName,
      firstName,
      t,
    })

    return new Response(pdfBytes, {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${language === 'mk' ? 'vremenski-zapisi' : 'time-entries'}-${startDate}-${endDate}.pdf"`,
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error('[export-pdf]', message, error)
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

type ReportType = 'userOnly' | 'companyOnly' | 'userAndCompany'

interface GeneratePDFOptions {
  entries: PdfEntry[]
  startDate: string
  endDate: string
  reportType: ReportType
  userName: string | null
  userEmail: string | null
  companyName: string | null
  firstName?: string | null
  t: PdfTranslations
}

function formatDateForDisplay(isoDate: string, locale: string): string {
  const d = new Date(isoDate)
  if (locale === 'mk-MK') {
    const day = d.getUTCDate().toString().padStart(2, '0')
    const month = (d.getUTCMonth() + 1).toString().padStart(2, '0')
    const year = d.getUTCFullYear()
    return `${day}.${month}.${year}`
  }
  const month = (d.getUTCMonth() + 1).toString().padStart(2, '0')
  const day = d.getUTCDate().toString().padStart(2, '0')
  const year = d.getUTCFullYear()
  return `${month}/${day}/${year}`
}

function hoursToHhMmSs(hours: number): string {
  const totalSeconds = Math.round(hours * 3600)
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = totalSeconds % 60
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

function formatTimeRange(startAt: string, endAt: string | null, locale: string): string {
  const start = new Date(startAt)
  const end = endAt ? new Date(endAt) : new Date()
  const sameDay = start.getUTCDate() === end.getUTCDate() && start.getUTCMonth() === end.getUTCMonth() && start.getUTCFullYear() === end.getUTCFullYear()
  const hour12 = locale !== 'mk-MK'
  const fmtShort = (d: Date) => d.toLocaleString(locale, { month: 'short', day: 'numeric' })
  const fmtTime = (d: Date) => d.toLocaleString(locale, { hour: '2-digit', minute: '2-digit', hour12 })
  if (sameDay) return `${fmtShort(start)} ${fmtTime(start)}-${fmtTime(end)}`
  return `${fmtShort(start)} ${fmtTime(start)} -> ${fmtShort(end)} ${fmtTime(end)}`
}

async function generatePDF(opts: GeneratePDFOptions): Promise<Uint8Array> {
  const { entries, startDate, endDate, reportType, userName, userEmail, companyName, firstName, t } = opts
  const locale = t.locale
  const pdfDoc = await PDFDocument.create()
  const page = pdfDoc.addPage([612, 792]) // US Letter size

  // For Macedonian, embed Noto Sans (supports Cyrillic); for English, use standard Helvetica
  let font, boldFont
  if (locale === 'mk-MK') {
    pdfDoc.registerFontkit(fontkit)
    const cyrillicFonts = await getCyrillicFonts()
    font = await pdfDoc.embedFont(cyrillicFonts.regular, { subset: true })
    boldFont = await pdfDoc.embedFont(cyrillicFonts.bold, { subset: true })
  } else {
    font = await pdfDoc.embedFont(StandardFonts.Helvetica)
    boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
  }

  let y = 750
  const margin = 50
  const lineHeight = 20
  const fontSize = 10
  const lightGray = rgb(0.96, 0.96, 0.96)
  const pillGray = rgb(0.9,  0.88, 0.95)
  const hour12 = locale !== 'mk-MK'

  if (reportType === 'userOnly') {
    const fromStr = formatDateForDisplay(startDate, locale)
    const toStr = formatDateForDisplay(endDate, locale)
    const sub = [userName, userEmail].filter(Boolean).join(' - ') || t.user
    page.drawText(`${t.detailedReport} - ${sub}`, {
      x: margin,
      y,
      size: 16,
      font: boldFont,
    })
    y -= 24
    page.drawText(`${fromStr} - ${toStr}`, { x: margin, y, size: fontSize, font })
    y -= lineHeight + 8

    const totalHours = entries.reduce((sum, entry) => {
      const s = new Date(entry.start_at)
      const e = entry.end_at ? new Date(entry.end_at) : new Date()
      return sum + (e.getTime() - s.getTime()) / (1000 * 60 * 60)
    }, 0)

    // Group entries by company (department name or fallback_work_label)
    type CompanyGroup = { name: string; entries: PdfEntry[]; subtotal: number }
    const byCompany = new Map<string, CompanyGroup>()
    for (const entry of entries) {
      const compKey = entry.departments?.name || entry.fallback_work_label || t.noCompanyLabel
      if (!byCompany.has(compKey)) {
        byCompany.set(compKey, { name: compKey, entries: [], subtotal: 0 })
      }
      const g = byCompany.get(compKey)!
      g.entries.push(entry)
      const h = (entry.end_at ? new Date(entry.end_at).getTime() : Date.now()) - new Date(entry.start_at).getTime()
      g.subtotal += h / (1000 * 60 * 60)
    }
    // Sort groups by total hours descending (most work first)
    const companyGroups = Array.from(byCompany.values())
      .map((g) => {
        g.entries.sort((a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime())
        return g
      })
      .sort((a, b) => b.subtotal - a.subtotal)

    page.drawText(t.timeEntriesFromTo(fromStr, toStr), { x: margin, y: y, size: fontSize + 1, font: boldFont })
    y -= lineHeight + 4

    const userOnlyHeaders = [t.description.toUpperCase(), t.duration.toUpperCase(), (t.timeDate).toUpperCase()]
    const userOnlyWidths = [240, 80, 192]
    const tableEndXUser = margin + 512
    const sep = rgb(0.92, 0.92, 0.92)
    const sectionBg = rgb(0.95, 0.95, 0.97)
    let currentPage = page

    for (const group of companyGroups) {
      const pct = totalHours > 0 ? ((group.subtotal / totalHours) * 100).toFixed(1) : '0.0'

      // Section header: company name + percentage + subtotal
      if (y < 160) {
        currentPage = pdfDoc.addPage([612, 792])
        y = 750
      }
      currentPage.drawRectangle({ x: margin, y: y - 6, width: 512, height: 2, color: sep })
      y -= 14
      // Draw section background bar
      currentPage.drawRectangle({ x: margin, y: y - 5, width: 512, height: 22, color: sectionBg })
      const sectionLabel = `${group.name} — ${pct}%`
      currentPage.drawText(sectionLabel, { x: margin + 6, y: y + 1, size: fontSize + 1, font: boldFont, maxWidth: 340 })
      const subtotalStr = hoursToHhMmSs(group.subtotal)
      currentPage.drawText(subtotalStr, { x: margin + 440, y: y + 1, size: fontSize, font: boldFont })
      y -= 24

      // Column headers
      let x = margin
      userOnlyHeaders.forEach((h, i) => {
        currentPage.drawText(h.substring(0, 18), { x, y, size: fontSize, font: boldFont, maxWidth: userOnlyWidths[i] - 2 })
        x += userOnlyWidths[i]
      })
      y -= lineHeight
      currentPage.drawLine({ start: { x: margin, y }, end: { x: tableEndXUser, y }, thickness: 1, color: rgb(0, 0, 0) })
      y -= lineHeight

      // Entries for this company group
      for (const entry of group.entries) {
        if (y < 120) {
          currentPage = pdfDoc.addPage([612, 792])
          y = 750
          x = margin
          userOnlyHeaders.forEach((h, i) => {
            currentPage.drawText(h.substring(0, 18), { x, y, size: fontSize, font: boldFont, maxWidth: userOnlyWidths[i] - 2 })
            x += userOnlyWidths[i]
          })
          y -= lineHeight
          currentPage.drawLine({ start: { x: margin, y }, end: { x: tableEndXUser, y }, thickness: 1, color: rgb(0, 0, 0) })
          y -= lineHeight
        }
        const start = new Date(entry.start_at)
        const end = entry.end_at ? new Date(entry.end_at) : new Date()
        const hours = (end.getTime() - start.getTime()) / (1000 * 60 * 60)
        const desc = (entry.description || t.na).substring(0, 42)
        const timeDate = `${start.toLocaleString(locale, { hour: 'numeric', minute: '2-digit', hour12 })} - ${end.toLocaleString(locale, { hour: 'numeric', minute: '2-digit', hour12 })} ${formatDateForDisplay(entry.start_at, locale)}`
        currentPage.drawText(desc, { x: margin, y, size: fontSize, font, maxWidth: userOnlyWidths[0] - 4 })
        currentPage.drawText(hoursToHhMmSs(hours), { x: margin + userOnlyWidths[0], y, size: fontSize, font })
        currentPage.drawText(timeDate.substring(0, 28), { x: margin + userOnlyWidths[0] + userOnlyWidths[1], y, size: fontSize, font, maxWidth: userOnlyWidths[2] - 4 })
        y -= lineHeight
      }

      // Group subtotal line
      y -= 4
      currentPage.drawLine({ start: { x: margin, y }, end: { x: tableEndXUser, y }, thickness: 0.5, color: sep })
      y -= lineHeight
      currentPage.drawText(`${t.companySubtotal}: ${hoursToHhMmSs(group.subtotal)}`, { x: margin, y, size: fontSize, font: boldFont })
      y -= lineHeight
    }

    // Grand total footer
    y -= 8
    currentPage.drawLine({ start: { x: margin, y }, end: { x: tableEndXUser, y }, thickness: 1, color: rgb(0, 0, 0) })
    y -= lineHeight
    currentPage.drawText(`${t.totalHours}: ${hoursToHhMmSs(totalHours)}`, { x: margin, y, size: fontSize + 2, font: boldFont })
    return await pdfDoc.save()
  }

  if (reportType === 'companyOnly') {
    const fromStr = formatDateForDisplay(startDate, locale)
    const toStr = formatDateForDisplay(endDate, locale)
    const deptName = String(companyName ?? t.company)

    type UserGroup = { key: string; name: string; email: string; department: string; entries: PdfEntry[]; subtotal: number }
    const byUser = new Map<string, UserGroup>()
    const rawEntries = Array.isArray(entries) ? entries : []
    for (const entry of rawEntries) {
      const row = entry as Record<string, unknown>
      const key = String(row?.user_id ?? entry.profiles?.email ?? 'unknown')
      const name = String(`${entry.profiles?.first_name ?? ''} ${entry.profiles?.last_name ?? ''}`.trim() || t.unknown)
      const email = String(entry.profiles?.email ?? '-')
      const department = String(entry.departments?.name ?? entry.fallback_work_label ?? deptName)
      if (!byUser.has(key)) {
        byUser.set(key, { key, name, email, department, entries: [], subtotal: 0 })
      }
      const g = byUser.get(key)!
      g.entries.push(entry)
      const h = (entry.end_at ? new Date(entry.end_at).getTime() : Date.now()) - new Date(entry.start_at).getTime()
      g.subtotal += h / (1000 * 60 * 60)
    }
    const userGroups = Array.from(byUser.values())
      .map((g) => {
        g.entries.sort((a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime())
        return g
      })
      .sort((a, b) => b.subtotal - a.subtotal)

    page.drawText(t.reportForCompany(deptName), { x: margin, y, size: 16, font: boldFont })
    y -= 24
    page.drawText(`${fromStr} - ${toStr}`, { x: margin, y, size: fontSize, font })
    y -= 28

    const colDesc = 280
    const colTime = 180
    const colDur = 52
    const tableW = colDesc + colTime + colDur
    const rowH = 22
    const sep = rgb(0.92, 0.92, 0.92)
    let grandTotal = 0
    let currentPage = page

    for (const group of userGroups) {
      if (y < 180) {
        currentPage = pdfDoc.addPage([612, 792])
        y = 750
      }
      currentPage.drawRectangle({ x: margin, y: y - 6, width: 512, height: 2, color: sep })
      y -= 10
      currentPage.drawText(group.name || t.unknown, { x: margin, y, size: fontSize + 1, font: boldFont })
      y -= lineHeight
      const emailStr = group.email.length > 48 ? group.email.substring(0, 45) + '...' : group.email
      // Do not show Department/company per user; report is for a single company (title only).
      currentPage.drawText(`${t.email}: ${emailStr}`, { x: margin, y, size: 9, font, maxWidth: 400 })
      currentPage.drawText(`${t.userTotal}: ${group.subtotal.toFixed(2)} h`, { x: margin + 380, y, size: fontSize, font: boldFont })
      y -= lineHeight + 4

      const subHeaders = [t.description, t.timeDate, t.duration]
      const subWidths = [colDesc, colTime, colDur]
      let x = margin
      subHeaders.forEach((h, i) => {
        currentPage.drawText(h, { x, y, size: 9, font: boldFont, maxWidth: subWidths[i] - 4 })
        x += subWidths[i]
      })
      y -= lineHeight
      currentPage.drawLine({ start: { x: margin, y }, end: { x: margin + tableW, y }, thickness: 1, color: rgb(0, 0, 0) })
      y -= 12

      for (const entry of group.entries) {
        if (y < 80) {
          currentPage = pdfDoc.addPage([612, 792])
          y = 750
          x = margin
          subHeaders.forEach((h, i) => {
            currentPage.drawText(h, { x, y, size: 9, font: boldFont, maxWidth: subWidths[i] - 4 })
            x += subWidths[i]
          })
          y -= lineHeight
          currentPage.drawLine({ start: { x: margin, y }, end: { x: margin + tableW, y }, thickness: 1, color: rgb(0, 0, 0) })
          y -= 12
        }
        const start = new Date(entry.start_at)
        const end = entry.end_at ? new Date(entry.end_at) : new Date()
        const hours = (end.getTime() - start.getTime()) / (1000 * 60 * 60)
        const desc = String(entry.description ?? '-').substring(0, 52)
        const timeRange = formatTimeRange(String(entry.start_at), entry.end_at ?? null, locale)
        currentPage.drawText(desc, { x: margin, y, size: 9, font, maxWidth: colDesc - 6 })
        currentPage.drawText(timeRange.substring(0, 32), { x: margin + colDesc, y, size: 9, font, maxWidth: colTime - 4 })
        const durText = `${hours.toFixed(2)} h`
        const durX = margin + colDesc + colTime + colDur - 38
        currentPage.drawText(durText, { x: durX, y, size: 9, font: boldFont })
        y -= rowH
        currentPage.drawLine({ start: { x: margin, y }, end: { x: margin + tableW, y }, thickness: 0.5, color: sep })
        y -= 10
        grandTotal += hours
      }
      y -= 12
    }

    y -= 8
    currentPage.drawLine({ start: { x: margin, y }, end: { x: margin + tableW, y }, thickness: 1, color: rgb(0, 0, 0) })
    y -= lineHeight
    currentPage.drawText(`${t.totalHours}: ${grandTotal.toFixed(2)} h`, { x: margin, y, size: fontSize + 2, font: boldFont })
    return await pdfDoc.save()
  }

  // userAndCompany: same layout as userOnly, with company name under Member pill
  const fromStr = formatDateForDisplay(startDate, locale)
  const toStr = formatDateForDisplay(endDate, locale)
  const sub = [userName, userEmail].filter(Boolean).join(' - ') || t.user
  page.drawText(`${t.detailedReport} - ${sub}`, {
    x: margin,
    y,
    size: 16,
    font: boldFont,
  })
  y -= 24
  page.drawText(`${fromStr} - ${toStr}`, { x: margin, y, size: fontSize, font })
  y -= lineHeight
  const memberLabel = `${t.memberIs} ${firstName ?? userName ?? t.user}`
  const pillW = font.widthOfTextAtSize(memberLabel, fontSize) + 16
  page.drawRectangle({ x: margin, y: y - 4, width: pillW, height: 20, color: pillGray })
  page.drawText(memberLabel, { x: margin + 8, y: y + 2, size: fontSize, font: boldFont })
  y -= lineHeight
  const companyLabel = companyName ? `${t.company}: ${companyName}` : ''
  if (companyLabel) {
    page.drawText(companyLabel, { x: margin, y, size: fontSize, font, maxWidth: 400 })
    y -= lineHeight
  }
  y -= companyLabel ? 12 : 8

  const totalHours = entries.reduce((sum, entry) => {
    const s = new Date(entry.start_at)
    const e = entry.end_at ? new Date(entry.end_at) : new Date()
    return sum + (e.getTime() - s.getTime()) / (1000 * 60 * 60)
  }, 0)

  page.drawText(t.timeEntriesFromTo(fromStr, toStr), { x: margin, y, size: fontSize + 1, font: boldFont })
  y -= lineHeight + 4

  const userOnlyHeaders = [t.description.toUpperCase(), t.duration.toUpperCase(), (t.timeDate).toUpperCase()]
  const userOnlyWidths = [240, 80, 192]
  const tableEndXUser = margin + 512
  let x = margin
  userOnlyHeaders.forEach((h, i) => {
    page.drawText(h.substring(0, 18), { x, y, size: fontSize, font: boldFont, maxWidth: userOnlyWidths[i] - 2 })
    x += userOnlyWidths[i]
  })
  y -= lineHeight
  page.drawLine({ start: { x: margin, y }, end: { x: tableEndXUser, y }, thickness: 1, color: rgb(0, 0, 0) })
  y -= lineHeight

  let currentPage = page
  entries.forEach((entry) => {
    if (y < 120) {
      const newPage = pdfDoc.addPage([612, 792])
      currentPage = newPage
      y = 750
      x = margin
      userOnlyHeaders.forEach((h, i) => {
        currentPage.drawText(h.substring(0, 18), { x, y, size: fontSize, font: boldFont, maxWidth: userOnlyWidths[i] - 2 })
        x += userOnlyWidths[i]
      })
      y -= lineHeight
      currentPage.drawLine({ start: { x: margin, y }, end: { x: tableEndXUser, y }, thickness: 1, color: rgb(0, 0, 0) })
      y -= lineHeight
    }
    const start = new Date(entry.start_at)
    const end = entry.end_at ? new Date(entry.end_at) : new Date()
    const hours = (end.getTime() - start.getTime()) / (1000 * 60 * 60)
    const desc = (entry.description || t.na).substring(0, 42)
    const timeDate = `${start.toLocaleString(locale, { hour: 'numeric', minute: '2-digit', hour12 })} - ${end.toLocaleString(locale, { hour: 'numeric', minute: '2-digit', hour12 })} ${formatDateForDisplay(entry.start_at, locale)}`
    currentPage.drawText(desc, { x: margin, y, size: fontSize, font, maxWidth: userOnlyWidths[0] - 4 })
    currentPage.drawText(hoursToHhMmSs(hours), { x: margin + userOnlyWidths[0], y, size: fontSize, font })
    currentPage.drawText(timeDate.substring(0, 28), { x: margin + userOnlyWidths[0] + userOnlyWidths[1], y, size: fontSize, font, maxWidth: userOnlyWidths[2] - 4 })
    y -= lineHeight
  })

  y -= 12
  currentPage.drawLine({ start: { x: margin, y }, end: { x: tableEndXUser, y }, thickness: 1, color: rgb(0, 0, 0) })
  y -= lineHeight
  currentPage.drawText(`${t.totalHours}: ${hoursToHhMmSs(totalHours)}`, { x: margin, y, size: fontSize + 2, font: boldFont })
  return await pdfDoc.save()
}
