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
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const sixMonthsAgo = new Date()
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6)

    // Delete soft-deleted users
    const { data: deletedUsers, error: usersError } = await supabaseClient
      .from('profiles')
      .select('id')
      .not('deleted_at', 'is', null)
      .lt('deleted_at', sixMonthsAgo.toISOString())

    if (usersError) {
      return new Response(
        JSON.stringify({ error: usersError.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    let deletedUsersCount = 0
    if (deletedUsers && deletedUsers.length > 0) {
      for (const user of deletedUsers) {
        const { error } = await supabaseClient
          .from('profiles')
          .delete()
          .eq('id', user.id)

        if (!error) {
          deletedUsersCount++
        }
      }
    }

    // Delete soft-deleted departments
    const { data: deletedDepartments, error: deptsError } = await supabaseClient
      .from('departments')
      .select('id')
      .not('deleted_at', 'is', null)
      .lt('deleted_at', sixMonthsAgo.toISOString())

    if (deptsError) {
      return new Response(
        JSON.stringify({ error: deptsError.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    let deletedDepartmentsCount = 0
    if (deletedDepartments && deletedDepartments.length > 0) {
      for (const dept of deletedDepartments) {
        const { error } = await supabaseClient
          .from('departments')
          .delete()
          .eq('id', dept.id)

        if (!error) {
          deletedDepartmentsCount++
        }
      }
    }

    return new Response(
      JSON.stringify({
        message: 'Hard delete job completed',
        deletedUsers: deletedUsersCount,
        deletedDepartments: deletedDepartmentsCount,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
