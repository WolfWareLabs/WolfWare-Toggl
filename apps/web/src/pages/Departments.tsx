import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { departmentsService } from '@/services/departments'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/EmptyState'
import { Building2 } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'

export function Departments() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingDept, setEditingDept] = useState<{ id: string; name: string } | null>(null)
  const [formData, setFormData] = useState({ name: '' })

  const { data: departments, isLoading } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => {
      const { data, error } = await departmentsService.getAll(true)
      if (error) throw new Error(error)
      return data
    },
  })

  const createMutation = useMutation({
    mutationFn: departmentsService.create,
    onSuccess: () => {
      toast({ title: t('common.success') })
      setDialogOpen(false)
      setFormData({ name: '' })
      queryClient.invalidateQueries({ queryKey: ['departments'] })
    },
    onError: (error: Error) => {
      toast({
        title: t('errors.generic'),
        description: error.message,
        variant: 'destructive',
      })
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      departmentsService.update(id, { name }),
    onSuccess: () => {
      toast({ title: t('common.success') })
      setDialogOpen(false)
      setEditingDept(null)
      setFormData({ name: '' })
      queryClient.invalidateQueries({ queryKey: ['departments'] })
    },
    onError: (error: Error) => {
      toast({
        title: t('errors.generic'),
        description: error.message,
        variant: 'destructive',
      })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: departmentsService.softDelete,
    onSuccess: () => {
      toast({ title: t('common.success') })
      queryClient.invalidateQueries({ queryKey: ['departments'] })
    },
    onError: (error: Error) => {
      toast({
        title: t('errors.generic'),
        description: error.message,
        variant: 'destructive',
      })
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (editingDept) {
      updateMutation.mutate({ id: editingDept.id, name: formData.name })
    } else {
      createMutation.mutate(formData)
    }
  }

  const openEditDialog = (dept: { id: string; name: string }) => {
    setEditingDept(dept)
    setFormData({ name: dept.name })
    setDialogOpen(true)
  }

  if (isLoading) {
    return (
      <div className="flex-1 min-h-0 overflow-auto bg-background">
        <div className="p-6">
          <Skeleton className="h-8 w-48 mb-8" />
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 min-h-0 overflow-auto bg-background">
      <div className="p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex justify-between items-center mb-8">
            <h1 className="text-3xl font-bold">{t('admin.departmentManagement')}</h1>
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button onClick={() => { setEditingDept(null); setFormData({ name: '' }) }}>
                  {t('common.create')}
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>
                    {editingDept ? t('common.edit') : t('common.create')} {t('admin.company')}
                  </DialogTitle>
                  <DialogDescription>
                    {editingDept ? t('admin.editCompanyName') : t('admin.createNewCompany')}
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="name">Name</Label>
                    <Input
                      id="name"
                      value={formData.name}
                      onChange={(e) => setFormData({ name: e.target.value })}
                      required
                    />
                  </div>
                  <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending}>
                    {createMutation.isPending || updateMutation.isPending
                      ? t('common.loading')
                      : t('common.save')}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          {departments && departments.length > 0 ? (
            <div className="grid gap-2">
              {departments.map((dept) => (
              <Card key={dept.id}>
                <CardHeader className="py-3 px-4">
                  <div className="flex justify-between items-center">
                    <CardTitle className="text-base font-medium">{dept.name}</CardTitle>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => openEditDialog(dept)}>
                        {t('common.edit')}
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => deleteMutation.mutate(dept.id)}
                        disabled={deleteMutation.isPending}
                      >
                        {t('common.delete')}
                      </Button>
                    </div>
                  </div>
                </CardHeader>
              </Card>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Building2}
              title={t('admin.noDepartments')}
              description={t('admin.createFirstDepartment')}
              action={
                <Button onClick={() => { setEditingDept(null); setFormData({ name: '' }); setDialogOpen(true) }}>
                  {t('common.create')}
                </Button>
              }
            />
          )}
        </div>
      </div>
    </div>
  )
}
