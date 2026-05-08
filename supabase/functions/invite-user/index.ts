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

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    if (!supabaseAnonKey) {
      return new Response(
        JSON.stringify({ error: 'Server configuration error' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Get Authorization header - try multiple variations
    const authHeader = req.headers.get('Authorization') || req.headers.get('authorization') || req.headers.get('AUTHORIZATION')
    
    // Create client with anon key for auth verification
    // Pass Authorization header in global headers so RLS works correctly
    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: authHeader ? { Authorization: authHeader } : {},
      },
    })
    // Create client with service role for database operations (bypasses RLS)
    const supabaseClient = createClient(supabaseUrl, supabaseServiceKey)

    let body
    try {
      body = await req.json()
    } catch (_parseError) {
      return new Response(
        JSON.stringify({ error: 'Invalid request body' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    const { email, first_name, last_name } = body

    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized', details: 'Missing Authorization header' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const authToken = authHeader.replace(/^Bearer\s+/i, '')
    
    // Use anon key client to verify user token (client already has auth header in global headers)
    const { data: { user }, error: getUserError } = await authClient.auth.getUser(authToken)

    if (!user || getUserError) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized', details: getUserError?.message || 'User not found' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Use service role client to query profile (bypasses RLS)
    const { data: profile } = await supabaseClient
      .from('profiles')
      .select('role, is_active, deleted_at')
      .eq('id', user.id)
      .single()

    // Admin invites are now reserved for superadmins only.
    if (!profile || profile.role !== 'superadmin' || !profile.is_active || profile.deleted_at) {
      return new Response(
        JSON.stringify({
          error: 'Forbidden',
          details: !profile ? 'Profile not found' : 'Only superadmins can invite admins',
        }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Generate secure token
    const tokenBytes = new Uint8Array(32)
    crypto.getRandomValues(tokenBytes)
    const token = Array.from(tokenBytes, (byte) => byte.toString(16).padStart(2, '0')).join('')

    // Hash token
    const encoder = new TextEncoder()
    const data = encoder.encode(token)
    const hashBuffer = await crypto.subtle.digest('SHA-256', data)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const tokenHash = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')

    // Check if email already exists in profiles (only block if user is active)
    const existingProfile = await supabaseClient
      .from('profiles')
      .select('id, email, is_active, deleted_at')
      .eq('email', email)
      .maybeSingle()

    if (existingProfile.data && existingProfile.data.is_active) {
      return new Response(
        JSON.stringify({ error: 'A user with this email already exists' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Check for existing pending invite (include first_name, last_name for resend fallback)
    const existingInvite = await supabaseClient
      .from('user_invites')
      .select('id, email, first_name, last_name, expires_at, accepted_at')
      .eq('email', email)
      .is('accepted_at', null)
      .maybeSingle()

    // If there's an existing pending invite and it's not a resend, return error
    if (existingInvite.data && !body.resend) {
      const isExpired = new Date(existingInvite.data.expires_at) < new Date()
      if (!isExpired) {
        return new Response(
          JSON.stringify({ error: 'An invite for this email already exists and is still valid' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      // If expired, we'll create a new one (treat as resend)
    }

    // If resend or expired invite exists, invalidate the old one first
    if (existingInvite.data && (body.resend || new Date(existingInvite.data.expires_at) < new Date())) {
      await supabaseClient
        .from('user_invites')
        .update({ accepted_at: new Date().toISOString() }) // Invalidate old invite
        .eq('id', existingInvite.data.id)
    }

    // For resend, fall back to existing invite's name if not provided in request body
    const finalFirstName = first_name || existingInvite.data?.first_name
    const finalLastName = last_name || existingInvite.data?.last_name

    if (!finalFirstName || !finalLastName) {
      return new Response(
        JSON.stringify({ error: 'first_name and last_name are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Create invite
    const expiresAt = new Date()
    expiresAt.setHours(expiresAt.getHours() + 24)

    const { data: invite, error: inviteError } = await supabaseClient
      .from('user_invites')
      .insert({
        email,
        first_name: finalFirstName,
        last_name: finalLastName,
        token_hash: tokenHash,
        expires_at: expiresAt.toISOString(),
        created_by: user.id,
        invited_role: 'admin',
      })
      .select()
      .single()

    if (inviteError) {
      return new Response(
        JSON.stringify({ error: inviteError.message }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Send email with invite link
    const appUrl = Deno.env.get('APP_URL')
    if (!appUrl) {
      return new Response(
        JSON.stringify({ error: 'Server configuration error: APP_URL is not set' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    const inviteUrl = `${appUrl}/invite-accept?token=${token}`
    const subject = 'You\'ve been invited as an admin on Galop Toggl'
    const emailBody = `
      Hello ${finalFirstName} ${finalLastName},
      
      You have been invited to Galop Toggl as an admin.
      
      Please click the link below to set your password and activate your account:
      ${inviteUrl}
      
      This link will expire in 24 hours.
      
      If you did not expect this invitation, please ignore this email.
    `

    // Send email using Gmail SMTP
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

    // Store email in outbound_emails table
    await supabaseClient
      .from('outbound_emails')
      .insert({
        to_email: email,
        template: 'invite_credentials',
        payload: {
          subject,
          body: emailBody,
          invite_url: inviteUrl,
          invite_id: invite.id,
        },
        status: emailStatus,
        error_message: errorMessage,
        sent_at: sentAt,
      })

    return new Response(
      JSON.stringify({ success: true, invite }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
