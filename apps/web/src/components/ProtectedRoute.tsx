import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'

interface ProtectedRouteProps {
  children: React.ReactNode
  requireAdmin?: boolean
  requireSuperadmin?: boolean
}

export function ProtectedRoute({
  children,
  requireAdmin = false,
  requireSuperadmin = false,
}: ProtectedRouteProps) {
  const { user, loading, isAdmin, isSuperadmin, mustChangePassword } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-muted-foreground">Loading...</div>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (!user.is_active || user.deleted_at) {
    return <Navigate to="/account-suspended" replace />
  }

  if (mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />
  }

  if (requireSuperadmin && !isSuperadmin) {
    return <Navigate to="/" replace />
  }

  if (requireAdmin && !isAdmin && !isSuperadmin) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}
