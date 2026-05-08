import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TimeEntryForm } from './timeEntry/TimeEntryForm'
import { timeEntriesService } from '@/services/timeEntries'
import { useToast } from '@/hooks/use-toast'
import type { CreateTimeEntryInput, UpdateTimeEntryInput } from '@/services/timeEntries'

export function QuickEntryButton() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [formOpen, setFormOpen] = useState(false)

  const createMutation = useMutation({
    mutationFn: (data: CreateTimeEntryInput) => timeEntriesService.create(data),
    onSuccess: () => {
      toast({ title: t('common.success') })
      queryClient.invalidateQueries({ queryKey: ['timeEntries'] })
      setFormOpen(false)
    },
    onError: (error: Error) => {
      toast({
        title: t('errors.generic'),
        description: error.message,
        variant: 'destructive',
      })
    },
  })

  const handleSubmit = async (data: CreateTimeEntryInput | UpdateTimeEntryInput) => {
    const now = new Date()
    const submitData: CreateTimeEntryInput = {
      ...(data as CreateTimeEntryInput),
      start_at: now.toISOString(),
      end_at: now.toISOString(),
    }
    await createMutation.mutateAsync(submitData)
  }

  return (
    <>
      <Button
        className="fixed bottom-8 right-8 rounded-full w-14 h-14 shadow-lg z-50"
        size="icon"
        onClick={() => setFormOpen(true)}
      >
        <Plus className="w-6 h-6" />
      </Button>
      <TimeEntryForm
        entry={null}
        open={formOpen}
        onOpenChange={setFormOpen}
        onSubmit={handleSubmit}
      />
    </>
  )
}
