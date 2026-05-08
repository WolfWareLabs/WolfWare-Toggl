import { useState, useEffect } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { departmentsService } from '@/services/departments'
import { timeEntriesService } from '@/services/timeEntries'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import type { Department } from '@/types'

interface EditRunningTimerProps {
  entryId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function EditRunningTimer({ entryId, open, onOpenChange }: EditRunningTimerProps) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [formData, setFormData] = useState({
    description: '',
    department_id: '',
    fallback_work_label: '',
  })

  const { data: entry } = useQuery({
    queryKey: ['timeEntry', entryId],
    queryFn: async () => {
      const { data, error } = await timeEntriesService.getById(entryId)
      if (error) throw new Error(error)
      return data
    },
    enabled: open && !!entryId,
  })

  const { data: departments } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => {
      const { data } = await departmentsService.getAll(true)
      return data
    },
  })

  const updateMutation = useMutation({
    mutationFn: async (updates: { description: string; department_id: string | null; fallback_work_label: string | null }) => {
      const { data, error } = await timeEntriesService.update(entryId, updates)
      if (error) {
        throw new Error(error)
      }
      return data
    },
    onSuccess: () => {
      toast({ title: t('common.success') })
      queryClient.invalidateQueries({ queryKey: ['runningTimer'] })
      queryClient.invalidateQueries({ queryKey: ['timeEntry', entryId] })
      queryClient.invalidateQueries({ queryKey: ['timeEntries'] })
      onOpenChange(false)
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

  useEffect(() => {
    if (entry && open) {
      setFormData({
        description: entry.description || '',
        department_id: entry.department_id || '',
        fallback_work_label: entry.fallback_work_label || '',
      })
    }
  }, [entry, open])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    if (!formData.department_id && !formData.fallback_work_label.trim()) {
      toast({
        title: t('errors.validation'),
        description: t('timeEntry.selectCompanyOrLabel'),
        variant: 'destructive',
      })
      return
    }

    updateMutation.mutate({
      description: formData.description,
      department_id: formData.department_id || null,
      fallback_work_label: formData.fallback_work_label || null,
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Running Timer</DialogTitle>
          <DialogDescription>{t('timeEntry.updateDescriptionAndCompany')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="description">{t('timeEntry.description')}</Label>
            <Input
              id="description"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              required
              maxLength={500}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="department">{t('timeEntry.department')}</Label>
            <Select
              value={formData.department_id}
              onValueChange={(value) => setFormData({ ...formData, department_id: value, fallback_work_label: '' })}
            >
              <SelectTrigger>
                <SelectValue placeholder={t('timeEntry.selectCompany')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">{t('common.none')}</SelectItem>
                {departments?.map((dept: Department) => (
                  <SelectItem key={dept.id} value={dept.id}>
                    {dept.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {!formData.department_id && (
            <div className="space-y-2">
              <Label htmlFor="fallback-label">{t('timeEntry.fallbackLabel')}</Label>
              <Input
                id="fallback-label"
                value={formData.fallback_work_label}
                onChange={(e) => setFormData({ ...formData, fallback_work_label: e.target.value })}
                required={!formData.department_id}
              />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? t('common.loading') : t('common.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
