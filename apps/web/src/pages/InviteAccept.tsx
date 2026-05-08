import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function InviteAccept() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')
  
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [validating, setValidating] = useState(true)
  const [inviteData, setInviteData] = useState<{ email: string; first_name: string; last_name: string } | null>(null)

  useEffect(() => {
    // Accept-invite is a public flow; clear any existing session (e.g. currently
    // logged-in superadmin) so the browser doesn't keep routing to that account.
    supabase.auth.signOut().catch(() => undefined)

    if (!token) {
      setError(t('admin.linkExpired'))
      setValidating(false)
      return
    }

    // Validate token
    const validateToken = async () => {
      try {
        const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
        const response = await fetch(`${supabaseUrl}/functions/v1/invite-validate?token=${token}`)
        const data = await response.json()

        if (!response.ok || data.error) {
          const errorCode = data.error || data.message || 'expired'
          const msg = errorCode === 'already_used' ? t('admin.linkAlreadyUsed') : t('admin.linkExpired')
          setError(msg)
          setValidating(false)
        } else {
          setInviteData(data)
          setValidating(false)
        }
      } catch (err) {
        setError(t('errors.generic'))
        setValidating(false)
      }
    }

    validateToken()
  }, [token, t])

  const validatePassword = (pwd: string): string | null => {
    if (pwd.length < 8) return 'auth.passwordMinLength'
    if (!/[A-Z]/.test(pwd)) return 'auth.passwordUppercase'
    if (!/[a-z]/.test(pwd)) return 'auth.passwordLowercase'
    if (!/[0-9]/.test(pwd)) return 'auth.passwordNumber'
    if (!/[^A-Za-z0-9]/.test(pwd)) return 'auth.passwordSpecial'
    return null
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (password !== confirmPassword) {
      setError(t('auth.passwordsDoNotMatch'))
      return
    }

    const passwordErrorKey = validatePassword(password)
    if (passwordErrorKey) {
      setError(t(passwordErrorKey))
      return
    }

    setLoading(true)

    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
      const response = await fetch(`${supabaseUrl}/functions/v1/invite-accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      })

      const data = await response.json()

      if (!response.ok || data.error) {
        setError(data.error || data.message || t('errors.generic'))
        setLoading(false)
      } else {
        // Ensure we land on a clean login screen for the newly accepted account.
        await supabase.auth.signOut().catch(() => undefined)
        navigate('/login')
      }
    } catch (err) {
      setError(t('errors.generic'))
      setLoading(false)
    }
  }

  if (validating) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-muted-foreground">{t('common.loading')}</div>
      </div>
    )
  }

  if (!inviteData) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>{t('errors.generic')}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-destructive">{error}</p>
            <Button className="w-full mt-4" onClick={() => navigate('/login')}>
              {t('common.back')}
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex items-center justify-center min-h-screen bg-background">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Set Your Password</CardTitle>
          <CardDescription>
            Welcome {inviteData.first_name} {inviteData.last_name}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="password">{t('auth.password')}</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={loading}
                minLength={8}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">{t('common.confirmNewPassword')}</Label>
              <Input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                disabled={loading}
                minLength={8}
              />
            </div>
            {error && <div className="text-sm text-destructive">{error}</div>}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? t('common.loading') : t('auth.createAccount')}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
