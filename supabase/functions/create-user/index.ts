import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface CreateUserBody {
  email?: string
  first_name?: string
  last_name?: string
  password?: string
  department_ids?: string[]
  timezone?: string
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

    let body: CreateUserBody
    try {
      body = (await req.json()) as CreateUserBody
    } catch (_parseError) {
      return new Response(
        JSON.stringify({ error: 'Invalid request body' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const email = (body.email ?? '').trim().toLowerCase()
    const first_name = (body.first_name ?? '').trim()
    const last_name = (body.last_name ?? '').trim()
    const password = body.password ?? ''
    const department_ids = Array.isArray(body.department_ids) ? body.department_ids : []
    const timezone = (body.timezone ?? 'Europe/Skopje').trim() || 'Europe/Skopje'

    if (!email || !first_name || !last_name || !password) {
      return new Response(
        JSON.stringify({
          error: 'email, first_name, last_name and password are required',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (password.length < 8) {
      return new Response(
        JSON.stringify({ error: 'Password must be at least 8 characters' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (department_ids.length === 0) {
      return new Response(
        JSON.stringify({ error: 'At least one company must be assigned to the user' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Verify caller and resolve their id (supports both legacy + JWT signing keys)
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

    // Caller must be an active admin
    const { data: requesterProfile } = await supabaseClient
      .from('profiles')
      .select('role, is_active, deleted_at')
      .eq('id', requesterId)
      .single()

    if (
      !requesterProfile ||
      requesterProfile.role !== 'admin' ||
      !requesterProfile.is_active ||
      requesterProfile.deleted_at
    ) {
      return new Response(
        JSON.stringify({
          error: 'Forbidden',
          details: !requesterProfile ? 'Profile not found' : 'Only admins can create users',
        }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // All requested companies must belong to this admin and be active
    const { data: ownedDepartments, error: depError } = await supabaseClient
      .from('departments')
      .select('id')
      .eq('created_by', requesterId)
      .eq('is_active', true)
      .in('id', department_ids)

    if (depError) {
      return new Response(
        JSON.stringify({ error: 'Failed to validate companies', details: depError.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const ownedIds = new Set((ownedDepartments ?? []).map((d) => d.id))
    const allOwned = department_ids.every((id) => ownedIds.has(id))
    if (!allOwned) {
      return new Response(
        JSON.stringify({
          error: 'One or more companies are not owned by the current admin',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Block creation if an active profile already exists for this email
    const { data: existingProfile } = await supabaseClient
      .from('profiles')
      .select('id, is_active')
      .eq('email', email)
      .maybeSingle()

    if (existingProfile && existingProfile.is_active) {
      return new Response(
        JSON.stringify({ error: 'A user with this email already exists' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 1. Create the auth user with a known password (admin-supplied)
    const { data: authUser, error: authError } = await supabaseClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    })

    if (authError || !authUser?.user) {
      return new Response(
        JSON.stringify({ error: authError?.message || 'Failed to create auth user' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const newUserId = authUser.user.id

    // 2. Insert (or revive) profile row
    let profileError: { message: string } | null = null
    if (existingProfile && !existingProfile.is_active) {
      const { error } = await supabaseClient
        .from('profiles')
        .update({
          is_active: true,
          deleted_at: null,
          first_name,
          last_name,
          role: 'user',
          created_by: requesterId,
          must_change_password: true,
          timezone,
        })
        .eq('id', existingProfile.id)
      profileError = error
    } else {
      const { error } = await supabaseClient
        .from('profiles')
        .insert({
          id: newUserId,
          email,
          first_name,
          last_name,
          role: 'user',
          created_by: requesterId,
          must_change_password: true,
          timezone,
        })
      profileError = error
    }

    if (profileError) {
      await supabaseClient.auth.admin.deleteUser(newUserId)
      return new Response(
        JSON.stringify({ error: 'Failed to create profile', details: profileError.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 3. Bulk insert user_departments (idempotent via primary key)
    const profileId = existingProfile?.id ?? newUserId
    const rows = department_ids.map((department_id) => ({
      user_id: profileId,
      department_id,
    }))

    const { error: udError } = await supabaseClient.from('user_departments').upsert(rows, {
      onConflict: 'user_id,department_id',
    })

    if (udError) {
      // Roll back: remove auth user + profile (cascade clears user_departments)
      await supabaseClient.auth.admin.deleteUser(newUserId)
      await supabaseClient.from('profiles').delete().eq('id', profileId)
      return new Response(
        JSON.stringify({
          error: 'Failed to assign companies to user',
          details: udError.message,
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    return new Response(
      JSON.stringify({
        success: true,
        user: { id: profileId, email, first_name, last_name },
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
