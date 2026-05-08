import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

async function activateProfile(client: ReturnType<typeof createClient>, userId: string) {
  return client.from('profiles').update({ is_active: true }).eq('id', userId)
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    if (!supabaseAnonKey || !supabaseServiceKey) {
      return new Response(
        JSON.stringify({ error: 'Server configuration error' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const authHeader =
      req.headers.get('Authorization') ||
      req.headers.get('authorization') ||
      req.headers.get('AUTHORIZATION')

    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized', details: 'Missing Authorization header' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const authToken = authHeader.replace(/^Bearer\s+/i, '')

    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const supabaseClient = createClient(supabaseUrl, supabaseServiceKey)

    let body: { userId?: string }
    try {
      body = await req.json()
    } catch (_parseError) {
      return new Response(
        JSON.stringify({ error: 'Invalid request body' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const { userId } = body
    if (!userId) {
      return new Response(
        JSON.stringify({ error: 'User ID is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const { data: claimsData, error: claimsError } = await authClient.auth.getClaims(authToken)
    let requesterId: string | null = claimsData?.claims?.sub ?? null
    if (!requesterId && !claimsError) {
      const {
        data: { user },
        error: getUserError,
      } = await authClient.auth.getUser(authToken)
      if (user) requesterId = user.id
      if (!requesterId || getUserError) {
        return new Response(
          JSON.stringify({
            error: 'Unauthorized',
            details: claimsError?.message || getUserError?.message || 'User not found',
          }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    } else if (claimsError || !requesterId) {
      return new Response(
        JSON.stringify({
          error: 'Unauthorized',
          details: claimsError?.message || 'User not found',
        }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const { data: requesterProfile } = await supabaseClient
      .from('profiles')
      .select('role, is_active, deleted_at')
      .eq('id', requesterId)
      .single()

    if (
      !requesterProfile ||
      !requesterProfile.is_active ||
      requesterProfile.deleted_at ||
      (requesterProfile.role !== 'admin' && requesterProfile.role !== 'superadmin')
    ) {
      return new Response(
        JSON.stringify({ error: 'Forbidden' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const { data: targetProfile } = await supabaseClient
      .from('profiles')
      .select('id, role, created_by, is_active, deleted_at')
      .eq('id', userId)
      .single()

    if (!targetProfile) {
      return new Response(
        JSON.stringify({ error: 'User not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (targetProfile.deleted_at) {
      return new Response(
        JSON.stringify({ error: 'Deleted accounts cannot be reactivated' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (targetProfile.is_active) {
      return new Response(
        JSON.stringify({ error: 'User is already active' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (requesterProfile.role === 'admin') {
      if (targetProfile.role !== 'user' || targetProfile.created_by !== requesterId) {
        return new Response(
          JSON.stringify({ error: 'Forbidden' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    } else if (requesterProfile.role === 'superadmin') {
      if (targetProfile.role !== 'admin') {
        return new Response(
          JSON.stringify({
            error: 'Forbidden',
            details: 'Superadmins can only manage admin accounts',
          }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    const profileUpdate = await activateProfile(supabaseClient, userId)
    if (profileUpdate.error) {
      return new Response(
        JSON.stringify({
          error: 'Failed to reactivate profile',
          details: profileUpdate.error.message,
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Cascade reactivate users created by this admin (only those that were
    // suspended, never the hard-deleted ones)
    let cascadedUsers = 0
    if (targetProfile.role === 'admin') {
      const { data: suspendedUsers } = await supabaseClient
        .from('profiles')
        .select('id')
        .eq('created_by', userId)
        .eq('role', 'user')
        .eq('is_active', false)
        .is('deleted_at', null)

      for (const u of suspendedUsers ?? []) {
        await activateProfile(supabaseClient, u.id)
        cascadedUsers += 1
      }
    }

    return new Response(
      JSON.stringify({ success: true, cascaded_users: cascadedUsers }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
