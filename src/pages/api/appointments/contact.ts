// src/pages/api/contact.ts
// Public contact form endpoint. Saves to contact_messages (zzlngx project),
// then emails staff. Email failure never loses a saved message.

import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';

export const prerender = false;

const env = (key: string): string | undefined =>
  ((import.meta.env as Record<string, string | undefined>)[key] ??
    process.env[key]) ||
  undefined;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const escapeHtml = (s: string) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );

// Each subject goes to one inbox. Unknown subjects fall back to the general inbox.
const SUBJECT_ROUTING: Record<string, string> = {
  Appointment: 'info@spmh.co.ke',
  'Medical Services': 'info@spmh.co.ke',
  'Patient Feedback': 'info@spmh.co.ke',
  Partnership: 'info@spmh.co.ke',
  Other: 'info@spmh.co.ke',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const POST: APIRoute = async ({ request }) => {
  try {
    let body: any;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid request.' }, 400);
    }

    const { fullName, emailAddress, phone, subject, message, honeypot } =
      body ?? {};

    // Spam trap: accept silently so bots think it worked
    if (honeypot) return json({ ok: true });

    if (!fullName || !emailAddress || !subject || !message) {
      return json({ error: 'All required fields must be filled.' }, 400);
    }
    if (!EMAIL_RE.test(emailAddress)) {
      return json({ error: 'Invalid email address.' }, 400);
    }

    const url = env('FEEDBACK_SUPABASE_URL');
    const key = env('FEEDBACK_SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) {
      console.error(
        '[contact] missing FEEDBACK_SUPABASE_URL or service role key',
      );
      return json(
        { error: 'Server configuration error. Please try again later.' },
        500,
      );
    }

    // 1. Save first. This is the record that must never be lost.
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: dbError } = await supabase.from('contact_messages').insert({
      full_name: String(fullName).trim(),
      email: String(emailAddress).trim().toLowerCase(),
      phone: phone ? String(phone).trim() : null,
      subject: String(subject),
      message: String(message).trim(),
      ip_address:
        request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        'unknown',
      user_agent: request.headers.get('user-agent') || 'unknown',
    });
    if (dbError) {
      console.error('[contact] save failed:', dbError);
      return json(
        { error: 'Failed to save your message. Please try again.' },
        500,
      );
    }

    // 2. Notify staff. A failure here does not undo the saved message.
    const resendKey = env('RESEND_API_KEY');
    if (resendKey) {
      try {
        const resend = new Resend(resendKey);
        const to =
          SUBJECT_ROUTING[subject] ??
          env('CONTACT_RECIPIENT_EMAIL') ??
          'info@spmh.co.ke';
        const cc = env('CONTACT_RECIPIENT_CC');

        const { error: mailError } = await resend.emails.send({
          from:
            env('APPOINTMENTS_FROM_EMAIL') ??
            "St. Paul's Mission Hospital <info@spmh.co.ke>",
          to: [to],
          ...(cc ? { cc: [cc] } : {}),
          replyTo: String(emailAddress).trim(),
          subject: `[SPMH Contact] ${subject} — ${fullName}`,
          html: `
            <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
              <h2 style="color:#125276;border-bottom:2px solid #860f0f;padding-bottom:10px">New message from the SPMH website</h2>
              <table style="width:100%;border-collapse:collapse;margin-top:20px">
                <tr><td style="padding:8px 0;font-weight:bold">Name:</td><td>${escapeHtml(fullName)}</td></tr>
                <tr><td style="padding:8px 0;font-weight:bold">Email:</td><td>${escapeHtml(emailAddress)}</td></tr>
                <tr><td style="padding:8px 0;font-weight:bold">Phone:</td><td>${escapeHtml(phone || 'Not provided')}</td></tr>
                <tr><td style="padding:8px 0;font-weight:bold">Subject:</td><td>${escapeHtml(subject)}</td></tr>
              </table>
              <div style="margin-top:20px;padding:16px;background:#f8fafc;border-left:3px solid #125276">
                <p style="margin:0;white-space:pre-wrap">${escapeHtml(message)}</p>
              </div>
            </div>`,
        });
        if (mailError)
          console.error('[contact] staff email failed:', mailError);
      } catch (mailErr: any) {
        console.error('[contact] staff email threw:', mailErr?.message);
      }
    } else {
      console.warn(
        '[contact] RESEND_API_KEY not set; message saved, no staff email sent',
      );
    }

    return json({ ok: true });
  } catch (err: any) {
    console.error('[contact] unexpected error:', err);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
};
