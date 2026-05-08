import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/utils'
import { Calendar, BarChart3, User, LayoutDashboard, Users, Building2, Shield } from 'lucide-react'

export function Navigation() {
  const { t } = useTranslation()
  const { isAdmin, isSuperadmin } = useAuth()
  const location = useLocation()

  let navItems: { path: string; label: string; icon: typeof Calendar }[]

  if (isSuperadmin) {
    navItems = [
      { path: '/', label: t('superadmin.adminManagement'), icon: Shield },
      { path: '/profile', label: t('common.profile'), icon: User },
    ]
  } else if (isAdmin) {
    navItems = [
      { path: '/', label: t('admin.dashboard'), icon: LayoutDashboard },
      { path: '/admin/users', label: t('admin.userManagement'), icon: Users },
      { path: '/admin/departments', label: t('admin.departmentManagement'), icon: Building2 },
      { path: '/analytics', label: t('analytics.title'), icon: BarChart3 },
      { path: '/profile', label: t('common.profile'), icon: User },
    ]
  } else {
    navItems = [
      { path: '/', label: t('calendar.navCalendar'), icon: Calendar },
      { path: '/analytics', label: t('analytics.title'), icon: BarChart3 },
      { path: '/profile', label: t('common.profile'), icon: User },
    ]
  }

  return (
    <nav className="w-52 shrink-0 flex flex-col border-r bg-background">
      <div className="px-4 pt-4 pb-6">
        <span className="font-bold text-lg text-foreground">{t('common.appName')}</span>
      </div>
      <div className="flex-1 flex flex-col pt-1 pb-4">
        {navItems.map((item) => {
          const Icon = item.icon
          const isActive = location.pathname === item.path
          return (
            <Link
              key={item.path}
              to={item.path}
              className={cn(
                'flex items-center gap-3 px-4 py-2.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary/20 text-primary border-r-[3px] border-primary'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground border-r-[3px] border-transparent'
              )}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {item.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
