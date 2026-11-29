import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';

export const prerender = false;

// ⚠️ Contact messages are stored in the NEWS/FEEDBACK project, not the main SPMH project
const supabase = createClient(
  import.meta.env.FEEDBACK_SUPABASE_URL,
  import.meta.env.FEEDBACK_SUPABASE_SERVICE_ROLE_KEY,
);

const resend = new Resend(import.meta.env.RESEND_API_KEY);

const subjectRouting: Record<string, string> = {
  Appointment: 'info@spmh.co.ke',
  'Medical Services': 'info@spmh.co.ke',
  'Patient Feedback': 'info@spmh.co.ke',
  Partnership: 'info@spmh.co.ke',
  Other: 'info@spmh.co.ke',
};

export const POST: APIRoute = async ({ request }) => {
  console.log('--- CONTACT API DEBUG ---');
  console.log('Contact DB URL:', import.meta.env.FEEDBACK_SUPABASE_URL);
  const jwt = import.meta.env.FEEDBACK_SUPABASE_SERVICE_ROLE_KEY;
  if (jwt) {
    const payload = JSON.parse(
      Buffer.from(jwt.split('.')[1], 'base64').toString(),
    );
    console.log('Service Key project ref:', payload.ref); // MUST equal "zzlngxryoalajdpsbpnn"
  }

  try {
    const body = await request.json();
    const { fullName, emailAddress, phone, subject, message, honeypot } = body;

    // 🛡️ Spam protection (honeypot)
    if (honeypot) {
      return new Response(JSON.stringify({ ok: true }), { status: 200 }); // silently accept
    }

    // ✅ Server-side validation (backup to frontend)
    if (!fullName || !emailAddress || !subject || !message) {
      return new Response(
        JSON.stringify({ error: 'All required fields must be filled.' }),
        { status: 400 },
      );
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(emailAddress)) {
      return new Response(JSON.stringify({ error: 'Invalid email address.' }), {
        status: 400,
      });
    }

    // 1️⃣ Save to Supabase
    const { error: dbError } = await supabase.from('contact_messages').insert({
      full_name: fullName,
      email: emailAddress,
      phone: phone || null,
      subject,
      message,
      ip_address: request.headers.get('x-forwarded-for') || 'unknown',
      user_agent: request.headers.get('user-agent') || 'unknown',
    });

    if (dbError) {
      console.error('Supabase error:', dbError);
      return new Response(
        JSON.stringify({
          error: 'Failed to save your message. Please try again.',
        }),
        { status: 500 },
      );
    }

    // 2️⃣ Send email via Resend
    const recipient =
      subjectRouting[subject] || import.meta.env.CONTACT_RECIPIENT_EMAIL;

    const { error: emailError } = await resend.emails.send({
      from: 'SPMH Website <noreply@spmh.co.ke>', // must be a verified Resend domain
      to: [recipient],
      cc: [import.meta.env.CONTACT_RECIPIENT_CC],
      reply_to: emailAddress,
      subject: `[SPMH Contact] ${subject} — ${fullName}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #125276; border-bottom: 2px solid #860f0f; padding-bottom: 10px;">
            New Message from SPMH Website
          </h2>
          <table style="width:100%; border-collapse: collapse; margin-top: 20px;">
            <tr><td style="padding:8px 0; font-weight:bold;">Name:</td><td>${fullName}</td></tr>
            <tr><td style="padding:8px 0; font-weight:bold;">Email:</td><td><a href="mailto:${emailAddress}">${emailAddress}</a></td></tr>
            <tr><td style="padding:8px 0; font-weight:bold;">Phone:</td><td>${phone || 'Not provided'}</td></tr>
            <tr><td style="padding:8px 0; font-weight:bold;">Subject:</td><td>${subject}</td></tr>
          </table>
          <div style="margin-top: 20px; padding: 16px; background: #f8fafc; border-left: 3px solid #125276;">
            <p style="margin:0; white-space: pre-wrap;">${message}</p>
          </div>
          <p style="margin-top: 24px; font-size: 12px; color: #666;">
            View all messages in the <a href="https://supabase.com/dashboard" style="color:#125276;">Supabase Dashboard →</a>
          </p>
        </div>
      `,
    });

    if (emailError) {
      console.error('Resend error:', emailError);
      // Don't fail the user — message is saved in the DB
    }

    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  } catch (err) {
    console.error('Unexpected error:', err);
    return new Response(
      JSON.stringify({ error: 'Something went wrong. Please try again.' }),
      { status: 500 },
    );
  }
};
