import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { startOfDay, endOfDay } from 'date-fns'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { departmentsService } from '@/services/departments'
import { EmptyState } from '@/components/EmptyState'
import { Building2 } from 'lucide-react'

export function AdminDashboard() {
  const { t } = useTranslation()
  const navigate = useNavigate()

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['adminStats'],
    queryFn: async () => {
      const todayStart = startOfDay(new Date()).toISOString()
      const todayEnd = endOfDay(new Date()).toISOString()

      // Total users (admins are isolated by RLS to their own users)
      const { count: totalUsers } = await supabase
        .from('profiles')
        .select('*', { count: 'exact', head: true })
        .eq('is_active', true)
        .eq('role', 'user')

      // Entries today (entries with time logged on today's date)
      const { count: entriesToday } = await supabase
        .from('time_entries')
        .select('*', { count: 'exact', head: true })
        .gte('start_at', todayStart)
        .lte('start_at', todayEnd)

      // Active timers
      const { count: activeTimers } = await supabase
        .from('time_entries')
        .select('*', { count: 'exact', head: true })
        .is('end_at', null)

      return {
        totalUsers: totalUsers || 0,
        entriesToday: entriesToday || 0,
        activeTimers: activeTimers || 0,
      }
    },
  })

  const { data: departments, isLoading: departmentsLoading } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => {
      const { data, error } = await departmentsService.getAll(true)
      if (error) throw new Error(error)
      return data
    },
  })

  return (
    <div className="flex-1 min-h-0 overflow-auto bg-background">
      <div className="p-6">
        <div>
          <div className="flex justify-between items-center mb-6">
            <h1 className="text-2xl font-bold">{t('admin.dashboard')}</h1>
          </div>
        <div className="grid gap-2 md:grid-cols-3 mb-6">
          {statsLoading ? (
            <>
              <Card>
                <CardHeader className="py-3 px-4">
                  <Skeleton className="h-4 w-24" />
                </CardHeader>
                <CardContent className="py-3 px-4 pt-0">
                  <Skeleton className="h-6 w-10" />
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="py-3 px-4">
                  <Skeleton className="h-4 w-28" />
                </CardHeader>
                <CardContent className="py-3 px-4 pt-0">
                  <Skeleton className="h-6 w-10" />
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="py-3 px-4">
                  <Skeleton className="h-4 w-24" />
                </CardHeader>
                <CardContent className="py-3 px-4 pt-0">
                  <Skeleton className="h-6 w-10" />
                </CardContent>
              </Card>
            </>
          ) : (
            <>
              <Card>
                <CardHeader className="py-3 px-4">
                  <CardTitle className="text-sm font-medium">{t('admin.totalUsers')}</CardTitle>
                </CardHeader>
                <CardContent className="py-3 px-4 pt-0">
                  <div className="text-xl font-bold">{stats?.totalUsers ?? 0}</div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="py-3 px-4">
                  <CardTitle className="text-sm font-medium">{t('admin.entriesToday')}</CardTitle>
                </CardHeader>
                <CardContent className="py-3 px-4 pt-0">
                  <div className="text-xl font-bold">{stats?.entriesToday ?? 0}</div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="py-3 px-4">
                  <CardTitle className="text-sm font-medium">{t('admin.activeTimers')}</CardTitle>
                </CardHeader>
                <CardContent className="py-3 px-4 pt-0">
                  <div className="text-xl font-bold">{stats?.activeTimers ?? 0}</div>
                </CardContent>
              </Card>
            </>
          )}
        </div>

        <div className="mt-6">
          <div className="flex justify-between items-center mb-3">
            <h2 className="text-lg font-semibold">{t('admin.departments')}</h2>
            <Button variant="outline" size="sm" onClick={() => navigate('/admin/departments')}>
              {t('admin.manageDepartments')}
            </Button>
          </div>
          {departmentsLoading ? (
            <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => (
                <Card key={i}>
                  <CardHeader className="py-3 px-4">
                    <Skeleton className="h-4 w-28" />
                  </CardHeader>
                </Card>
              ))}
            </div>
          ) : departments && departments.length > 0 ? (
            <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
              {departments.slice(0, 6).map((dept) => (
                <Card key={dept.id}>
                  <CardHeader className="py-3 px-4">
                    <CardTitle className="text-base font-medium">{dept.name}</CardTitle>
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
                <Button onClick={() => navigate('/admin/departments')}>
                  {t('common.create')}
                </Button>
              }
            />
          )}
        </div>
        </div>
      </div>
    </div>
  )
}
