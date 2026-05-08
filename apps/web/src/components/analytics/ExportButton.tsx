import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { exportService } from '@/services/exports'
import { useToast } from '@/hooks/use-toast'
import { format, subMonths } from 'date-fns'

interface ExportButtonProps {
  dateRange?: { start: Date; end: Date }
  userId?: string | null
  departmentId?: string | null
  canExport?: boolean
  isAdmin?: boolean
}

const defaultStart = format(subMonths(new Date(), 1), 'yyyy-MM-dd')
const defaultEnd = format(new Date(), 'yyyy-MM-dd')

export function ExportButton({ dateRange, userId, departmentId, canExport = true, isAdmin = false }: ExportButtonProps) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [fallbackStart, setFallbackStart] = useState(defaultStart)
  const [fallbackEnd, setFallbackEnd] = useState(defaultEnd)
  const [loading, setLoading] = useState(false)

  const exportStart = dateRange ? format(dateRange.start, 'yyyy-MM-dd') : fallbackStart
  const exportEnd = dateRange ? format(dateRange.end, 'yyyy-MM-dd') : fallbackEnd

  const handleCSVExport = async () => {
    setLoading(true)
    try {
      await exportService.exportCSV({
        startDate: exportStart,
        endDate: exportEnd,
        userId,
        departmentId,
        isAdmin,
      })
      toast({
        title: t('common.success'),
        description: t('export.csvSuccess'),
      })
      setOpen(false)
    } catch (error) {
      toast({
        title: t('errors.generic'),
        description: error instanceof Error ? error.message : t('export.failed'),
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  const handlePDFExport = async () => {
    setLoading(true)
    try {
      await exportService.exportPDF({
        startDate: exportStart,
        endDate: exportEnd,
        userId,
        departmentId,
        isAdmin,
        language: i18n.language,
      })
      toast({
        title: t('common.success'),
        description: t('export.pdfSuccess'),
      })
      setOpen(false)
    } catch (error) {
      toast({
        title: t('errors.generic'),
        description: error instanceof Error ? error.message : t('export.failed'),
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button disabled={!canExport}>{t('common.export')}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('common.export')}</DialogTitle>
          <DialogDescription>
            {dateRange
              ? t('export.descriptionWithRange', { start: exportStart, end: exportEnd })
              : t('export.description')}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {!dateRange && (
            <>
              <div className="space-y-2">
                <Label htmlFor="export-start">{t('common.startDate')}</Label>
                <Input
                  id="export-start"
                  type="date"
                  value={fallbackStart}
                  onChange={(e) => setFallbackStart(e.target.value)}
                  max={fallbackEnd}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="export-end">{t('common.endDate')}</Label>
                <Input
                  id="export-end"
                  type="date"
                  value={fallbackEnd}
                  onChange={(e) => setFallbackEnd(e.target.value)}
                  min={fallbackStart}
                />
              </div>
            </>
          )}
          <div className="flex gap-2">
            <Button onClick={handleCSVExport} disabled={loading} className="flex-1">
              Export CSV
            </Button>
            <Button onClick={handlePDFExport} disabled={loading} variant="outline" className="flex-1">
              Export PDF
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
