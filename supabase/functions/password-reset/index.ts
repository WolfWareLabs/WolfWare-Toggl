import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { crypto } from 'https://deno.land/std@0.168.0/crypto/mod.ts'
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const url = new URL(req.url)
  let action = url.pathname.split('/').pop() as string
  let body: Record<string, unknown> | null = null
  if (action === 'password-reset') {
    try {
      body = (await req.json()) as Record<string, unknown>
      action = (body?.action as string) ?? action
    } catch {
      // leave action as-is
    }
  }

  const supabaseClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  )

  if (action === 'request') {
    try {
      const { email } = (body ?? (await req.json())) as { email: string }

      // Find user
      const { data: profile } = await supabaseClient
        .from('profiles')
        .select('id')
        .eq('email', email)
        .eq('is_active', true)
        .single()

      if (!profile) {
        return new Response(
          JSON.stringify({ error: 'User not found' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // Check rate limiting (5 requests per 30 minutes)
      const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString()
      const { count } = await supabaseClient
        .from('password_reset_codes')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', profile.id)
        .gte('created_at', thirtyMinutesAgo)

      if (count && count >= 5) {
        return new Response(
          JSON.stringify({ error: 'Too many requests. Please try again later.' }),
          { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // Generate 6-digit code
      const code = Math.floor(100000 + Math.random() * 900000).toString()

      // Hash code
      const encoder = new TextEncoder()
      const data = encoder.encode(code)
      const hashBuffer = await crypto.subtle.digest('SHA-256', data)
      const hashArray = Array.from(new Uint8Array(hashBuffer))
      const codeHash = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')

      // Store code (use UTC milliseconds to avoid timezone quirks in Edge)
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString()

      await supabaseClient
        .from('password_reset_codes')
        .insert({
          user_id: profile.id,
          code_hash: codeHash,
          expires_at: expiresAt,
        })

      // Send email with reset code via SMTP (same pattern as invite-user)
      const subject = 'Password Reset Code'
      const emailBody = `
        Hello,
        
        You have requested a password reset for your Galop Toggl account.
        
        Your reset code is: ${code}
        
        This code will expire in 10 minutes.
        
        If you did not request this reset, please ignore this email.
      `

      const smtpUser = Deno.env.get('SMTP_USER')
      const smtpPass = Deno.env.get('SMTP_PASS')
      const emailFrom = Deno.env.get('EMAIL_FROM') || smtpUser
      let emailStatus = 'pending'
      let errorMessage: string | null = null
      let sentAt: string | null = null

      if (smtpUser && smtpPass) {
        const client = new SMTPClient({
          connection: {
            hostname: 'smtp.gmail.com',
            port: 465,
            tls: true,
            auth: {
              username: smtpUser,
              password: smtpPass,
            },
          },
        })
        try {
          await client.send({
            from: emailFrom,
            to: email,
            subject,
            content: emailBody.trim(),
            html: emailBody.replace(/\n/g, '<br>'),
          })
          await client.close()
          emailStatus = 'sent'
          sentAt = new Date().toISOString()
        } catch (emailErr: unknown) {
          try {
            await Promise.resolve(client.close()).catch(() => {})
          } catch (_) {
            /* ignore close errors */
          }
          emailStatus = 'failed'
          errorMessage = emailErr instanceof Error ? emailErr.message : String(emailErr)
        }
      }

      // Store in outbound_emails (payload does not contain plain code)
      await supabaseClient
        .from('outbound_emails')
        .insert({
          to_email: email,
          template: 'reset_code',
          payload: {
            subject,
            user_id: profile.id,
          },
          status: emailStatus,
          error_message: errorMessage,
          sent_at: sentAt,
        })

      return new Response(
        JSON.stringify({ success: true }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    } catch (error) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
  }

  if (action === 'verify') {
    try {
      const payload = (body ?? (await req.json())) as { email: string; code: string | number; newPassword?: string }
      const email = String(payload.email ?? '').trim()
      const code = String(payload.code ?? '').replace(/\D/g, '').slice(0, 6)
      const newPassword = payload.newPassword != null ? String(payload.newPassword) : undefined

      // Find user
      const { data: profile } = await supabaseClient
        .from('profiles')
        .select('id')
        .eq('email', email)
        .single()

      if (!profile) {
        return new Response(
          JSON.stringify({ error: 'User not found' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // Hash submitted code
      const encoder = new TextEncoder()
      const data = encoder.encode(code)
      const hashBuffer = await crypto.subtle.digest('SHA-256', data)
      const hashArray = Array.from(new Uint8Array(hashBuffer))
      const codeHash = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')

      // Find valid code (use UTC now for comparison)
      const nowIso = new Date(Date.now()).toISOString()
      const { data: resetCode } = await supabaseClient
        .from('password_reset_codes')
        .select('*')
        .eq('user_id', profile.id)
        .eq('code_hash', codeHash)
        .is('consumed_at', null)
        .is('invalidated_at', null)
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false })
        .limit(1)
        .single()

      if (!resetCode) {
        // Increment attempt count if code exists but is wrong
        const { data: latestCode } = await supabaseClient
          .from('password_reset_codes')
          .select('*')
          .eq('user_id', profile.id)
          .is('consumed_at', null)
          .is('invalidated_at', null)
          .gt('expires_at', nowIso)
          .order('created_at', { ascending: false })
          .limit(1)
          .single()

        if (latestCode) {
          const newAttemptCount = (latestCode.attempt_count || 0) + 1
          if (newAttemptCount >= 5) {
            await supabaseClient
              .from('password_reset_codes')
              .update({ invalidated_at: new Date().toISOString() })
              .eq('id', latestCode.id)
          } else {
            await supabaseClient
              .from('password_reset_codes')
              .update({ attempt_count: newAttemptCount })
              .eq('id', latestCode.id)
          }
        }

        return new Response(
          JSON.stringify({ error: 'Invalid or expired code' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // If only verifying the code (no newPassword), return success so user can proceed to set password
      if (newPassword == null || String(newPassword).length === 0) {
        return new Response(
          JSON.stringify({ success: true }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // Update password
      const { error: updateError } = await supabaseClient.auth.admin.updateUserById(
        profile.id,
        { password: newPassword }
      )

      if (updateError) {
        return new Response(
          JSON.stringify({ error: updateError.message }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // Mark code as consumed
      await supabaseClient
        .from('password_reset_codes')
        .update({ consumed_at: new Date().toISOString() })
        .eq('id', resetCode.id)

      return new Response(
        JSON.stringify({ success: true }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    } catch (error) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
  }

  return new Response(
    JSON.stringify({ error: 'Invalid action' }),
    { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
  )
})
