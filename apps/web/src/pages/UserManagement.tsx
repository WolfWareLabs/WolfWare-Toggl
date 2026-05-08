import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { usersService } from '@/services/users'
import { departmentsService } from '@/services/departments'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/EmptyState'
import { Users } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import type { Profile } from '@/types'

const ITEMS_PER_PAGE = 10

interface CreateForm {
  email: string
  first_name: string
  last_name: string
  password: string
  department_ids: string[]
}

const emptyCreateForm: CreateForm = {
  email: '',
  first_name: '',
  last_name: '',
  password: '',
  department_ids: [],
}

function usePagination<T>(items: T[]) {
  const [page, setPage] = useState(1)
  const totalPages = Math.max(1, Math.ceil(items.length / ITEMS_PER_PAGE))
  const paginatedItems = items.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE)

  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [totalPages, page])

  const resetPage = () => setPage(1)

  return { page, setPage, totalPages, paginatedItems, resetPage }
}

export function UserManagement() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState<CreateForm>(emptyCreateForm)
  const [editOpen, setEditOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<Profile | null>(null)
  const [editForm, setEditForm] = useState({ first_name: '', last_name: '' })
  const [editDepartmentIds, setEditDepartmentIds] = useState<string[]>([])

  const { data: activeUsers, isLoading: activeLoading } = useQuery({
    queryKey: ['users', 'active'],
    queryFn: async () => {
      const { data, error } = await usersService.getAll(true)
      if (error) throw new Error(error)
      return data
    },
  })

  const { data: suspendedUsers } = useQuery({
    queryKey: ['users', 'suspended'],
    queryFn: async () => {
      const { data, error } = await usersService.getAll(false)
      if (error) throw new Error(error)
      return (data || []).filter((u) => !u.is_active)
    },
  })

  const { data: departments } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => {
      const { data, error } = await departmentsService.getAll(true)
      if (error) throw new Error(error)
      return data
    },
  })

  const activePagination = usePagination(activeUsers || [])

  const createMutation = useMutation({
    mutationFn: usersService.createUser,
    onSuccess: (result) => {
      if (result.error) {
        toast({ title: t('errors.generic'), description: result.error, variant: 'destructive' })
        return
      }
      toast({ title: t('admin.userCreated') })
      setCreateOpen(false)
      setCreateForm(emptyCreateForm)
      queryClient.invalidateQueries({ queryKey: ['users', 'active'] })
    },
    onError: (error: Error) => {
      toast({ title: t('errors.generic'), description: error.message, variant: 'destructive' })
    },
  })

  const suspendMutation = useMutation({
    mutationFn: usersService.suspendUser,
    onSuccess: (result) => {
      if (result.error) {
        toast({ title: t('errors.generic'), description: result.error, variant: 'destructive' })
        return
      }
      toast({ title: t('admin.userSuspended') })
      queryClient.invalidateQueries({ queryKey: ['users', 'active'] })
      queryClient.invalidateQueries({ queryKey: ['users', 'suspended'] })
    },
  })

  const reactivateMutation = useMutation({
    mutationFn: usersService.reactivateUser,
    onSuccess: (result) => {
      if (result.error) {
        toast({ title: t('errors.generic'), description: result.error, variant: 'destructive' })
        return
      }
      toast({ title: t('admin.userReactivated') })
      queryClient.invalidateQueries({ queryKey: ['users', 'active'] })
      queryClient.invalidateQueries({ queryKey: ['users', 'suspended'] })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await usersService.softDelete(id)
    },
    onSuccess: () => {
      toast({ title: t('admin.userDeleted') })
      queryClient.invalidateQueries({ queryKey: ['users', 'active'] })
      queryClient.invalidateQueries({ queryKey: ['users', 'suspended'] })
    },
    onError: (error: Error) => {
      toast({ title: t('errors.generic'), description: error.message, variant: 'destructive' })
    },
  })

  const updateNameMutation = useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: { first_name: string; last_name: string } }) =>
      usersService.updateUserName(id, updates),
    onSuccess: (result) => {
      if (result.error) {
        toast({ title: t('errors.generic'), description: result.error, variant: 'destructive' })
        return
      }
      toast({ title: t('common.success') })
    },
  })

  const updateDepartmentsMutation = useMutation({
    mutationFn: ({ id, departmentIds }: { id: string; departmentIds: string[] }) =>
      usersService.setDepartmentIds(id, departmentIds),
    onSuccess: (result) => {
      if (result.error) {
        toast({ title: t('errors.generic'), description: result.error, variant: 'destructive' })
      }
    },
  })

  const toggleCreateDept = (id: string) => {
    setCreateForm((prev) => ({
      ...prev,
      department_ids: prev.department_ids.includes(id)
        ? prev.department_ids.filter((x) => x !== id)
        : [...prev.department_ids, id],
    }))
  }

  const toggleEditDept = (id: string) => {
    setEditDepartmentIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (createForm.department_ids.length === 0) {
      toast({
        title: t('errors.generic'),
        description: t('admin.atLeastOneCompany'),
        variant: 'destructive',
      })
      return
    }
    createMutation.mutate(createForm)
  }

  const openEdit = async (user: Profile) => {
    setEditingUser(user)
    setEditForm({ first_name: user.first_name || '', last_name: user.last_name || '' })
    const { data: assigned } = await usersService.getDepartmentIds(user.id)
    setEditDepartmentIds(assigned)
    setEditOpen(true)
  }

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingUser) return
    await updateNameMutation.mutateAsync({ id: editingUser.id, updates: editForm })
    await updateDepartmentsMutation.mutateAsync({
      id: editingUser.id,
      departmentIds: editDepartmentIds,
    })
    queryClient.invalidateQueries({ queryKey: ['users', 'active'] })
    setEditOpen(false)
    setEditingUser(null)
  }

  const departmentOptions = useMemo(() => departments ?? [], [departments])

  return (
    <div className="flex-1 min-h-0 overflow-auto bg-background">
      <div className="p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex justify-between items-center mb-8">
            <h1 className="text-3xl font-bold">{t('admin.userManagement')}</h1>
            <Dialog open={createOpen} onOpenChange={setCreateOpen}>
              <DialogTrigger asChild>
                <Button
                  onClick={() => {
                    setCreateForm(emptyCreateForm)
                  }}
                >
                  {t('admin.createUser')}
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t('admin.createUser')}</DialogTitle>
                  <DialogDescription>{t('admin.createUserDescription')}</DialogDescription>
                </DialogHeader>
                <form onSubmit={handleCreate} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="create-email">{t('auth.email')}</Label>
                    <Input
                      id="create-email"
                      type="email"
                      value={createForm.email}
                      onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="create-first">{t('admin.firstName')}</Label>
                      <Input
                        id="create-first"
                        value={createForm.first_name}
                        onChange={(e) =>
                          setCreateForm({ ...createForm, first_name: e.target.value })
                        }
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="create-last">{t('admin.lastName')}</Label>
                      <Input
                        id="create-last"
                        value={createForm.last_name}
                        onChange={(e) =>
                          setCreateForm({ ...createForm, last_name: e.target.value })
                        }
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="create-password">{t('auth.password')}</Label>
                    <Input
                      id="create-password"
                      type="text"
                      value={createForm.password}
                      onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                      required
                      autoComplete="new-password"
                    />
                    <p className="text-xs text-muted-foreground">
                      {t('admin.passwordHint')}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label>{t('admin.assignedCompanies')}</Label>
                    {departmentOptions.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        {t('admin.createCompanyFirst')}
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-44 overflow-auto rounded-md border p-2">
                        {departmentOptions.map((dept) => (
                          <label
                            key={dept.id}
                            className="flex items-center gap-2 text-sm cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              className="h-4 w-4"
                              checked={createForm.department_ids.includes(dept.id)}
                              onChange={() => toggleCreateDept(dept.id)}
                            />
                            <span>{dept.name}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                  <Button
                    type="submit"
                    disabled={createMutation.isPending || departmentOptions.length === 0}
                  >
                    {createMutation.isPending ? t('common.loading') : t('common.create')}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          <section className="mb-10">
            <h2 className="text-xl font-semibold mb-4">{t('admin.activeUsers')}</h2>
            {activeLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : activeUsers && activeUsers.length > 0 ? (
              <div className="grid gap-2">
                {activePagination.paginatedItems.map((user) => (
                  <Card key={user.id}>
                    <CardHeader className="py-3 px-4">
                      <div className="flex justify-between items-center">
                        <div>
                          <CardTitle className="text-base font-medium">
                            {user.first_name} {user.last_name}
                          </CardTitle>
                          <p className="text-sm text-muted-foreground">{user.email}</p>
                        </div>
                        <div className="flex gap-2">
                          <Button variant="outline" size="sm" onClick={() => openEdit(user)}>
                            {t('common.edit')}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => suspendMutation.mutate(user.id)}
                            disabled={suspendMutation.isPending}
                          >
                            {t('admin.suspend')}
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => {
                              if (confirm(t('admin.deleteUser'))) {
                                deleteMutation.mutate(user.id)
                              }
                            }}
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
                icon={Users}
                title={t('admin.noUsers')}
                description={t('admin.createFirstUser')}
              />
            )}
          </section>

          <section>
            <h2 className="text-xl font-semibold mb-4">{t('admin.suspendedUsers')}</h2>
            {suspendedUsers && suspendedUsers.length > 0 ? (
              <div className="grid gap-2">
                {suspendedUsers.map((user) => (
                  <Card key={user.id}>
                    <CardHeader className="py-3 px-4">
                      <div className="flex justify-between items-center">
                        <div>
                          <CardTitle className="text-base font-medium">
                            {user.first_name} {user.last_name}
                          </CardTitle>
                          <p className="text-sm text-muted-foreground">{user.email}</p>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => reactivateMutation.mutate(user.id)}
                            disabled={reactivateMutation.isPending}
                          >
                            {t('admin.reactivate')}
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => {
                              if (confirm(t('admin.deleteUser'))) {
                                deleteMutation.mutate(user.id)
                              }
                            }}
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
              <p className="text-sm text-muted-foreground">{t('admin.noSuspendedUsers')}</p>
            )}
          </section>
        </div>
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('admin.editUser')}</DialogTitle>
            <DialogDescription>{t('admin.editUserDescription')}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="edit-first">{t('admin.firstName')}</Label>
                <Input
                  id="edit-first"
                  value={editForm.first_name}
                  onChange={(e) => setEditForm({ ...editForm, first_name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-last">{t('admin.lastName')}</Label>
                <Input
                  id="edit-last"
                  value={editForm.last_name}
                  onChange={(e) => setEditForm({ ...editForm, last_name: e.target.value })}
                  required
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>{t('admin.assignedCompanies')}</Label>
              {departmentOptions.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('admin.createCompanyFirst')}</p>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-auto rounded-md border p-2">
                  {departmentOptions.map((dept) => (
                    <label
                      key={dept.id}
                      className="flex items-center gap-2 text-sm cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={editDepartmentIds.includes(dept.id)}
                        onChange={() => toggleEditDept(dept.id)}
                      />
                      <span>{dept.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <Button
              type="submit"
              disabled={updateNameMutation.isPending || updateDepartmentsMutation.isPending}
            >
              {updateNameMutation.isPending ? t('common.loading') : t('common.save')}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
