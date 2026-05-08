import { useNavigate } from 'react-router-dom'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ShieldAlert } from 'lucide-react'
import { supabase } from '@/lib/supabase'

export function AccountSuspended() {
  const navigate = useNavigate()

  return (
    <div className="flex items-center justify-center min-h-screen bg-background px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
            <ShieldAlert className="h-6 w-6 text-destructive" />
          </div>
          <CardTitle>404 - Access Restricted</CardTitle>
          <CardDescription>
            Your account currently has no access. Please contact support to restore access and
            continue.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            className="w-full"
            variant="outline"
            onClick={async () => {
              await supabase.auth.signOut()
              navigate('/login', { replace: true })
            }}
          >
            Back to login
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
