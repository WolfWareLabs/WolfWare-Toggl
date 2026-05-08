import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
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
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Find timers running longer than 8 hours
    const eightHoursAgo = new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString()

    const { data: runningTimers, error } = await supabaseClient
      .from('time_entries')
      .select('*, profiles:user_id (email, first_name, last_name)')
      .is('end_at', null)
      .lt('start_at', eightHoursAgo)

    if (error) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!runningTimers || runningTimers.length === 0) {
      return new Response(
        JSON.stringify({ message: 'No timers to stop', stopped: 0 }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Stop each timer and send email notification
    let stoppedCount = 0
    for (const timer of runningTimers) {
      const startTime = new Date(timer.start_at)
      const endTime = new Date(startTime.getTime() + 8 * 60 * 60 * 1000)

      await supabaseClient
        .from('time_entries')
        .update({ end_at: endTime.toISOString() })
        .eq('id', timer.id)

      // Send email notification via SMTP (same pattern as invite-user)
      if (timer.profiles?.email) {
        const duration = 8 // hours
        const subject = 'Timer Auto-Stopped'
        const body = `
          Hello ${timer.profiles.first_name || 'User'},
          
          Your timer has been automatically stopped after running for ${duration} hours.
          
          Details:
          - Start time: ${new Date(timer.start_at).toLocaleString()}
          - Duration: ${duration} hours
          - Description: ${timer.description || 'No description'}
          
          Please log in to review and adjust your time entry if needed.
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
              to: timer.profiles.email,
              subject,
              content: body.trim(),
              html: body.replace(/\n/g, '<br>'),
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

        await supabaseClient
          .from('outbound_emails')
          .insert({
            to_email: timer.profiles.email,
            template: 'timer_auto_stop',
            payload: {
              subject,
              body,
              timer_id: timer.id,
              start_at: timer.start_at,
              duration_hours: duration,
            },
            status: emailStatus,
            error_message: errorMessage,
            sent_at: sentAt,
          })
      }

      stoppedCount++
    }

    return new Response(
      JSON.stringify({ message: 'Timers stopped', stopped: stoppedCount }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
