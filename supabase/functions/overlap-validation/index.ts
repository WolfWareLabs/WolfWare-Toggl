import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Get the authorization header (JWT token) - try all casings (runtime may send lowercase)
    const authHeader = req.headers.get('Authorization') || req.headers.get('authorization') || req.headers.get('AUTHORIZATION')
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization header' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Create authenticated Supabase client using the user's JWT token
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: {
          headers: {
            Authorization: authHeader,
          },
        },
      }
    )

    let requestBody: { start_at?: string; end_at?: string | null; user_id?: string; exclude_id?: string }
    try {
      requestBody = await req.json()
    } catch (_error) {
      return new Response(
        JSON.stringify({ error: 'Invalid JSON in request body' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const { start_at, end_at, user_id, exclude_id } = requestBody

    if (!start_at || !user_id) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Verify user_id matches authenticated user
    const { data: { user: authUser }, error: authError } = await supabaseClient.auth.getUser()
    if (authError || !authUser || authUser.id !== user_id) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized: user_id does not match authenticated user' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Build overlap query
    let query = supabaseClient
      .from('time_entries')
      .select('id')
      .eq('user_id', user_id)
      .eq('allow_overlap', false)

    if (exclude_id) {
      query = query.neq('id', exclude_id)
    }

    let data, error
    if (end_at) {
      // Check overlaps: existing entry starts before new entry ends AND existing entry ends after new entry starts
      const result = await query
        .lt('start_at', end_at)
        .gt('end_at', start_at)
      data = result.data
      error = result.error
    } else {
      // Check overlaps with running timer - any running timer overlaps with a new running timer
      let runningTimerQuery = supabaseClient
        .from('time_entries')
        .select('id')
        .eq('user_id', user_id)
        .eq('allow_overlap', false)
        .is('end_at', null)

      if (exclude_id) {
        runningTimerQuery = runningTimerQuery.neq('id', exclude_id)
      }

      const runningResult = await runningTimerQuery
      
      // Also check if new running timer overlaps with existing completed entries
      let completedQuery = supabaseClient
        .from('time_entries')
        .select('id')
        .eq('user_id', user_id)
        .eq('allow_overlap', false)
        .not('end_at', 'is', null)
        .lt('start_at', new Date().toISOString()) // Existing entry started before now
        .gt('end_at', start_at) // Existing entry ends after new timer starts

      if (exclude_id) {
        completedQuery = completedQuery.neq('id', exclude_id)
      }

      const completedResult = await completedQuery
      
      // Combine results
      const runningIds = runningResult.data || []
      const completedIds = completedResult.data || []
      data = [...runningIds, ...completedIds]
      error = runningResult.error || completedResult.error
    }

    if (error) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const hasOverlap = data && data.length > 0

    return new Response(
      JSON.stringify({ hasOverlap, overlappingEntries: data || [] }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Internal server error'
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
