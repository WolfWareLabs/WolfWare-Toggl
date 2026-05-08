import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import { Switch } from '@/components/ui/switch'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { useTheme } from '@/contexts/ThemeContext'
import { LogOut } from 'lucide-react'

function DarkModeToggle() {
  const { t } = useTranslation()
  const { theme, toggleTheme } = useTheme()

  return (
    <div className="flex items-center justify-between">
      <div>
        <Label>{t('common.darkMode')}</Label>
        <p className="text-sm text-muted-foreground">{t('common.darkModeDescription')}</p>
      </div>
      <Switch checked={theme === 'dark'} onCheckedChange={toggleTheme} />
    </div>
  )
}

export function Profile() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const { user, loading: profileLoading, logout } = useAuth()
  const queryClient = useQueryClient()
  const [formData, setFormData] = useState({
    first_name: user?.first_name || '',
    last_name: user?.last_name || '',
    timezone: user?.timezone || 'Europe/Skopje',
  })
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  })

  const updateProfileMutation = useMutation({
    mutationFn: async (updates: { first_name: string; last_name: string; timezone: string }) => {
      const { error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', user?.id)

      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      toast({ title: t('common.success') })
      queryClient.invalidateQueries({ queryKey: ['user'] })
    },
    onError: (error: Error) => {
      toast({
        title: t('errors.generic'),
        description: error.message,
        variant: 'destructive',
      })
    },
  })

  const updatePasswordMutation = useMutation({
    mutationFn: async (newPassword: string) => {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      toast({ title: t('auth.passwordChanged') })
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' })
    },
    onError: (error: Error) => {
      toast({
        title: t('errors.generic'),
        description: error.message,
        variant: 'destructive',
      })
    },
  })

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    updateProfileMutation.mutate(formData)
  }

  const validatePassword = (pwd: string): string | null => {
    if (pwd.length < 8) return 'auth.passwordMinLength'
    if (!/[A-Z]/.test(pwd)) return 'auth.passwordUppercase'
    if (!/[a-z]/.test(pwd)) return 'auth.passwordLowercase'
    if (!/[0-9]/.test(pwd)) return 'auth.passwordNumber'
    if (!/[^A-Za-z0-9]/.test(pwd)) return 'auth.passwordSpecial'
    return null
  }

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast({
        title: t('errors.validation'),
        description: t('auth.passwordsDoNotMatch'),
        variant: 'destructive',
      })
      return
    }
    const passwordErrorKey = validatePassword(passwordForm.newPassword)
    if (passwordErrorKey) {
      toast({
        title: t('errors.validation'),
        description: t(passwordErrorKey),
        variant: 'destructive',
      })
      return
    }
    updatePasswordMutation.mutate(passwordForm.newPassword)
  }

  if (profileLoading) {
    return (
      <div className="flex-1 min-h-0 overflow-auto bg-background">
        <div className="p-6">
          <div className="max-w-2xl space-y-6">
            <Skeleton className="h-9 w-24" />
            <Card>
              <CardHeader>
                <Skeleton className="h-6 w-40" />
                <Skeleton className="h-4 w-64 mt-2" />
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-10 w-full" />
                </div>
                <div className="space-y-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-10 w-full" />
                </div>
                <div className="space-y-2">
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="h-10 w-full" />
                </div>
                <Skeleton className="h-10 w-20" />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <Skeleton className="h-6 w-36" />
                <Skeleton className="h-4 w-48 mt-2" />
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-10 w-full" />
                </div>
                <div className="space-y-2">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-10 w-full" />
                </div>
                <Skeleton className="h-10 w-36" />
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    )
  }

  if (!user) return null

  return (
    <div className="flex-1 min-h-0 overflow-auto bg-background">
      <div className="p-6">
        <div className="max-w-2xl space-y-6">
          <h1 className="text-3xl font-bold">{t('common.profile')}</h1>

          <Card>
            <CardHeader>
              <CardTitle>{t('common.profileInformation')}</CardTitle>
              <CardDescription>{t('common.profileInformationDescription')}</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleProfileSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="first_name">{t('admin.firstName')}</Label>
                  <Input
                    id="first_name"
                    value={formData.first_name}
                    onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="last_name">{t('admin.lastName')}</Label>
                  <Input
                    id="last_name"
                    value={formData.last_name}
                    onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="timezone">{t('admin.timezone')}</Label>
                  <Select
                    value={formData.timezone}
                    onValueChange={(value) => setFormData({ ...formData, timezone: value })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-[300px]">
                      {Intl.supportedValuesOf('timeZone').map((tz) => (
                        <SelectItem key={tz} value={tz}>
                          {tz.replace(/_/g, ' ')}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button type="submit" disabled={updateProfileMutation.isPending}>
                  {updateProfileMutation.isPending ? t('common.loading') : t('common.save')}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('common.changePassword')}</CardTitle>
              <CardDescription>{t('common.changePasswordDescription')}</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="newPassword">{t('auth.password')}</Label>
                  <Input
                    id="newPassword"
                    type="password"
                    value={passwordForm.newPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                    required
                    minLength={8}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">{t('common.confirmNewPassword')}</Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    value={passwordForm.confirmPassword}
                    onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                    required
                    minLength={8}
                  />
                </div>
                <Button type="submit" disabled={updatePasswordMutation.isPending}>
                  {updatePasswordMutation.isPending ? t('common.loading') : t('auth.resetPassword')}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('common.preferences')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <DarkModeToggle />
              <div className="border-t pt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <Label>{t('common.language')}</Label>
                    <p className="text-sm text-muted-foreground">{t('common.languageDescription')}</p>
                  </div>
                  <LanguageSwitcher />
                </div>
              </div>
              <div className="border-t pt-4">
                <Button
                  variant="outline"
                  onClick={logout}
                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                >
                  <LogOut className="w-4 h-4 mr-2" />
                  {t('common.logout')}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
