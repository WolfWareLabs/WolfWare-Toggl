import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { crypto } from 'https://deno.land/std@0.168.0/crypto/mod.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { token, password } = await req.json()

    if (!token || !password) {
      return new Response(
        JSON.stringify({ error: 'Token and password required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Hash token
    const encoder = new TextEncoder()
    const data = encoder.encode(token)
    const hashBuffer = await crypto.subtle.digest('SHA-256', data)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const tokenHash = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')

    // Find and validate invite
    const { data: invite, error: inviteError } = await supabaseClient
      .from('user_invites')
      .select('*')
      .eq('token_hash', tokenHash)
      .is('accepted_at', null)
      .gt('expires_at', new Date().toISOString())
      .single()

    if (inviteError || !invite) {
      return new Response(
        JSON.stringify({ error: 'Invalid or expired invite' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Check if there's an existing soft-deleted profile for this email
    const { data: existingProfile } = await supabaseClient
      .from('profiles')
      .select('id, is_active')
      .eq('email', invite.email)
      .maybeSingle()

    const inviteRole = invite.invited_role ?? 'admin'
    const inviteCreatedBy = invite.created_by ?? null

    if (existingProfile && !existingProfile.is_active) {
      // Reactivate soft-deleted user: unban auth user, update password, reactivate profile
      const { error: unbanError } = await supabaseClient.auth.admin.updateUserById(
        existingProfile.id,
        { password, ban_duration: 'none', email_confirm: true }
      )

      if (unbanError) {
        return new Response(
          JSON.stringify({ error: unbanError.message || 'Failed to reactivate user' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // Reactivate profile and re-apply role/ownership from the invite
      const { error: reactivateError } = await supabaseClient
        .from('profiles')
        .update({
          is_active: true,
          deleted_at: null,
          first_name: invite.first_name,
          last_name: invite.last_name,
          role: inviteRole,
          created_by: inviteCreatedBy,
          must_change_password: false,
        })
        .eq('id', existingProfile.id)

      if (reactivateError) {
        return new Response(
          JSON.stringify({ error: 'Failed to reactivate profile' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    } else if (existingProfile && existingProfile.is_active) {
      // Active user already exists -- shouldn't happen but guard against it
      return new Response(
        JSON.stringify({ error: 'A user with this email is already active' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    } else {
      // No existing profile -- create new auth user and profile
      const { data: authUser, error: authError } = await supabaseClient.auth.admin.createUser({
        email: invite.email,
        password: password,
        email_confirm: true,
      })

      if (authError || !authUser.user) {
        return new Response(
          JSON.stringify({ error: authError?.message || 'Failed to create user' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // Create profile with role + ownership taken from the invite. The accepter
      // sets their own password during this call, so must_change_password=false.
      const { error: profileError } = await supabaseClient
        .from('profiles')
        .insert({
          id: authUser.user.id,
          email: invite.email,
          first_name: invite.first_name,
          last_name: invite.last_name,
          role: inviteRole,
          created_by: inviteCreatedBy,
          must_change_password: false,
        })

      if (profileError) {
        // Rollback: delete auth user
        await supabaseClient.auth.admin.deleteUser(authUser.user.id)
        return new Response(
          JSON.stringify({ error: 'Failed to create profile' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    // Mark invite as accepted
    await supabaseClient
      .from('user_invites')
      .update({ accepted_at: new Date().toISOString() })
      .eq('id', invite.id)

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
})
