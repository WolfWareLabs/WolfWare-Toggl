import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type Action = 'suspend' | 'delete'

async function setProfileState(
  client: SupabaseClient,
  userId: string,
  patch: Record<string, unknown>
) {
  return client.from('profiles').update(patch).eq('id', userId)
}

async function hardDeleteSingleAccount(client: SupabaseClient, userId: string) {
  const { error: resetCodesError } = await client
    .from('password_reset_codes')
    .delete()
    .eq('user_id', userId)
  if (resetCodesError) return { error: resetCodesError }

  const { error: assignmentsError } = await client
    .from('user_departments')
    .delete()
    .eq('user_id', userId)
  if (assignmentsError) return { error: assignmentsError }

  const { error: entriesError } = await client
    .from('time_entries')
    .delete()
    .eq('user_id', userId)
  if (entriesError) return { error: entriesError }

  const { error: profileDeleteError } = await client
    .from('profiles')
    .delete()
    .eq('id', userId)
  if (profileDeleteError) return { error: profileDeleteError }

  const { error: authDeleteError } = await client.auth.admin.deleteUser(userId)
  if (authDeleteError) return { error: authDeleteError }

  return { error: null }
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

    let body: { userId?: string; action?: Action }
    try {
      body = await req.json()
    } catch (_parseError) {
      return new Response(
        JSON.stringify({ error: 'Invalid request body' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const { userId } = body
    const action: Action = body.action === 'delete' ? 'delete' : 'suspend'

    if (!userId) {
      return new Response(
        JSON.stringify({ error: 'User ID is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Resolve caller id (supports JWT signing keys)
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

    if (requesterId === userId) {
      return new Response(
        JSON.stringify({ error: 'You cannot deactivate your own account' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Caller profile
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

    // Target profile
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

    // Permission matrix
    if (requesterProfile.role === 'admin') {
      if (targetProfile.role !== 'user' || targetProfile.created_by !== requesterId) {
        return new Response(
          JSON.stringify({
            error: 'Forbidden',
            details: 'Admins can only manage users they created',
          }),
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

    if (action === 'suspend' && !targetProfile.is_active) {
      return new Response(
        JSON.stringify({ error: 'User is already suspended or deleted' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Cascade for admin target
    let cascadedUsers = 0
    if (targetProfile.role === 'admin') {
      const { data: ownedUsers } = await supabaseClient
        .from('profiles')
        .select('id, is_active')
        .eq('created_by', userId)
        .eq('role', 'user')

      for (const u of ownedUsers ?? []) {
        if (action === 'suspend') {
          await setProfileState(supabaseClient, u.id, { is_active: false })
        } else {
          const hardDelete = await hardDeleteSingleAccount(supabaseClient, u.id)
          if (hardDelete.error) {
            return new Response(
              JSON.stringify({
                error: 'Failed to hard delete managed user',
                details: hardDelete.error.message,
              }),
              { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          }
        }
        cascadedUsers += 1
      }
    }

    // Apply to target itself
    if (action === 'suspend') {
      const targetUpdate = await setProfileState(supabaseClient, userId, { is_active: false })
      if (targetUpdate.error) {
        return new Response(
          JSON.stringify({
            error: 'Failed to update profile',
            details: targetUpdate.error.message,
          }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    } else {
      if (targetProfile.role === 'admin') {
        // For hard delete of admin, clear invites they issued to avoid FK blocks.
        const { error: invitesDeleteError } = await supabaseClient
          .from('user_invites')
          .delete()
          .eq('created_by', userId)
        if (invitesDeleteError) {
          return new Response(
            JSON.stringify({
              error: 'Failed to delete admin invites',
              details: invitesDeleteError.message,
            }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
      }

      const hardDeleteTarget = await hardDeleteSingleAccount(supabaseClient, userId)
      if (hardDeleteTarget.error) {
        return new Response(
          JSON.stringify({
            error: 'Failed to hard delete account',
            details: hardDeleteTarget.error.message,
          }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        action,
        cascaded_users: cascadedUsers,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
