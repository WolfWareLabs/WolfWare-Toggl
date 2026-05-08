import { Outlet } from 'react-router-dom'
import { Navigation } from '@/components/Navigation'

export function MainLayout() {
  return (
    <div className="h-screen flex overflow-hidden bg-background">
      <Navigation />
      <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <Outlet />
      </main>
    </div>
  )
}
