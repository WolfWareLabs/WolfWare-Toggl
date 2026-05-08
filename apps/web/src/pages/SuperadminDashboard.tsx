import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { usersService } from '@/services/users'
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
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/EmptyState'
import { useToast } from '@/hooks/use-toast'
import { Shield, Mail, Clock } from 'lucide-react'
import type { Profile } from '@/types'

interface InviteForm {
  email: string
  first_name: string
  last_name: string
}

export function SuperadminDashboard() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteForm, setInviteForm] = useState<InviteForm>({
    email: '',
    first_name: '',
    last_name: '',
  })

  const { data: activeAdmins, isLoading: activeLoading } = useQuery({
    queryKey: ['admins', 'active'],
    queryFn: async () => {
      const { data, error } = await usersService.getAllAdmins(true)
      if (error) throw new Error(error)
      return data
    },
  })

  const { data: suspendedAdmins, isLoading: suspendedLoading } = useQuery({
    queryKey: ['admins', 'suspended'],
    queryFn: async () => {
      const { data, error } = await usersService.getAllAdmins(false)
      if (error) throw new Error(error)
      return (data || []).filter((p) => !p.is_active)
    },
  })

  const { data: pendingInvites } = useQuery({
    queryKey: ['admin-invites'],
    queryFn: async () => {
      const { data, error } = await usersService.getPendingInvites()
      if (error) return []
      return data
    },
  })

  const inviteMutation = useMutation({
    mutationFn: usersService.inviteAdmin,
    onSuccess: (result) => {
      if (result.error) {
        toast({
          title: t('errors.generic'),
          description: result.error,
          variant: 'destructive',
        })
        return
      }
      toast({ title: t('admin.inviteSent') })
      setInviteOpen(false)
      setInviteForm({ email: '', first_name: '', last_name: '' })
      queryClient.invalidateQueries({ queryKey: ['admin-invites'] })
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
      toast({ title: t('superadmin.suspended') })
      queryClient.invalidateQueries({ queryKey: ['admins', 'active'] })
      queryClient.invalidateQueries({ queryKey: ['admins', 'suspended'] })
    },
  })

  const reactivateMutation = useMutation({
    mutationFn: usersService.reactivateUser,
    onSuccess: (result) => {
      if (result.error) {
        toast({ title: t('errors.generic'), description: result.error, variant: 'destructive' })
        return
      }
      toast({ title: t('superadmin.reactivated') })
      queryClient.invalidateQueries({ queryKey: ['admins', 'active'] })
      queryClient.invalidateQueries({ queryKey: ['admins', 'suspended'] })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await usersService.softDelete(id)
    },
    onSuccess: () => {
      toast({ title: t('superadmin.deleted') })
      queryClient.invalidateQueries({ queryKey: ['admins', 'active'] })
      queryClient.invalidateQueries({ queryKey: ['admins', 'suspended'] })
    },
    onError: (error: Error) => {
      toast({ title: t('errors.generic'), description: error.message, variant: 'destructive' })
    },
  })

  const handleSubmitInvite = (e: React.FormEvent) => {
    e.preventDefault()
    inviteMutation.mutate(inviteForm)
  }

  const formatDate = (dateStr: string) =>
    new Date(dateStr).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })

  const renderAdminCard = (admin: Profile, suspended: boolean) => (
    <Card key={admin.id}>
      <CardHeader className="py-3 px-4">
        <div className="flex justify-between items-center">
          <div>
            <CardTitle className="text-base font-medium">
              {admin.first_name} {admin.last_name}
            </CardTitle>
            <p className="text-sm text-muted-foreground">{admin.email}</p>
          </div>
          <div className="flex gap-2">
            {suspended ? (
              <Button
                variant="outline"
                size="sm"
                disabled={reactivateMutation.isPending}
                onClick={() => reactivateMutation.mutate(admin.id)}
              >
                {t('superadmin.reactivate')}
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={suspendMutation.isPending}
                onClick={() => suspendMutation.mutate(admin.id)}
              >
                {t('superadmin.suspend')}
              </Button>
            )}
            <Button
              variant="destructive"
              size="sm"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (confirm(t('superadmin.confirmDelete'))) {
                  deleteMutation.mutate(admin.id)
                }
              }}
            >
              {t('common.delete')}
            </Button>
          </div>
        </div>
      </CardHeader>
    </Card>
  )

  return (
    <div className="flex-1 min-h-0 overflow-auto bg-background">
      <div className="p-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex justify-between items-center mb-8">
            <h1 className="text-3xl font-bold">{t('superadmin.adminManagement')}</h1>
            <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
              <DialogTrigger asChild>
                <Button>{t('superadmin.inviteAdmin')}</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t('superadmin.inviteAdmin')}</DialogTitle>
                  <DialogDescription>{t('superadmin.inviteAdminDescription')}</DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmitInvite} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="invite-email">{t('auth.email')}</Label>
                    <Input
                      id="invite-email"
                      type="email"
                      value={inviteForm.email}
                      onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="invite-first">{t('admin.firstName')}</Label>
                    <Input
                      id="invite-first"
                      value={inviteForm.first_name}
                      onChange={(e) =>
                        setInviteForm({ ...inviteForm, first_name: e.target.value })
                      }
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="invite-last">{t('admin.lastName')}</Label>
                    <Input
                      id="invite-last"
                      value={inviteForm.last_name}
                      onChange={(e) =>
                        setInviteForm({ ...inviteForm, last_name: e.target.value })
                      }
                      required
                    />
                  </div>
                  <Button type="submit" disabled={inviteMutation.isPending}>
                    {inviteMutation.isPending ? t('common.loading') : t('superadmin.sendInvite')}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          <section className="mb-10">
            <h2 className="text-xl font-semibold mb-4">{t('superadmin.activeAdmins')}</h2>
            {activeLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : activeAdmins && activeAdmins.length > 0 ? (
              <div className="grid gap-2">
                {activeAdmins.map((admin) => renderAdminCard(admin, false))}
              </div>
            ) : (
              <EmptyState
                icon={Shield}
                title={t('superadmin.noAdmins')}
                description={t('superadmin.inviteFirstAdmin')}
              />
            )}
          </section>

          <section className="mb-10">
            <h2 className="text-xl font-semibold mb-4">{t('superadmin.suspendedAdmins')}</h2>
            {suspendedLoading ? (
              <Skeleton className="h-14 w-full" />
            ) : suspendedAdmins && suspendedAdmins.length > 0 ? (
              <div className="grid gap-2">
                {suspendedAdmins.map((admin) => renderAdminCard(admin, true))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t('superadmin.noSuspendedAdmins')}</p>
            )}
          </section>

          <section>
            <h2 className="text-xl font-semibold mb-4">{t('admin.pendingInvites')}</h2>
            {pendingInvites && pendingInvites.length > 0 ? (
              <div className="grid gap-2">
                {pendingInvites.map((invite) => {
                  const expired = new Date(invite.expires_at) < new Date()
                  return (
                    <Card key={invite.email}>
                      <CardHeader className="py-3 px-4">
                        <div className="flex justify-between items-center">
                          <div>
                            <div className="flex items-center gap-2">
                              <CardTitle className="text-base font-medium">
                                {invite.first_name} {invite.last_name}
                              </CardTitle>
                              <Badge variant={expired ? 'destructive' : 'secondary'}>
                                {expired ? t('admin.inviteExpired') : t('admin.invitePending')}
                              </Badge>
                            </div>
                            <p className="text-sm text-muted-foreground">{invite.email}</p>
                            <div className="flex items-center gap-3 mt-1">
                              <span className="text-xs text-muted-foreground flex items-center gap-1">
                                <Mail className="h-3 w-3" />
                                {t('admin.sentOn')} {formatDate(invite.created_at)}
                              </span>
                              {expired && (
                                <span className="text-xs text-muted-foreground flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  {formatDate(invite.expires_at)}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                usersService
                                  .resendInvite(invite.email)
                                  .then((result) => {
                                    if (result.error) {
                                      toast({
                                        title: t('errors.generic'),
                                        description: result.error,
                                        variant: 'destructive',
                                      })
                                    } else {
                                      toast({ title: t('admin.inviteSent') })
                                      queryClient.invalidateQueries({
                                        queryKey: ['admin-invites'],
                                      })
                                    }
                                  })
                              }
                            >
                              {t('admin.resendInvite')}
                            </Button>
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => {
                                if (confirm(t('admin.confirmCancelInvite'))) {
                                  usersService.cancelInvite(invite.email).then(() => {
                                    queryClient.invalidateQueries({ queryKey: ['admin-invites'] })
                                  })
                                }
                              }}
                            >
                              {t('admin.cancelInvite')}
                            </Button>
                          </div>
                        </div>
                      </CardHeader>
                    </Card>
                  )
                })}
              </div>
            ) : (
              <EmptyState icon={Mail} title={t('admin.noPendingInvites')} description="" />
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
