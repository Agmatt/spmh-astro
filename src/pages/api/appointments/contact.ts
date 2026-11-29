// src/pages/api/appointments/contact.ts
// Public contact form endpoint. Saves to contact_messages (zzlngx project),
// notifies staff, and emails the sender a receipt when an address was given.
// Saving comes first: an email failure never loses a message.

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

// Header-safe text (no line breaks in subjects or names)
const oneLine = (s: string) =>
  String(s)
    .replace(/[\r\n]+/g, ' ')
    .trim();

const SUBJECT_ROUTING: Record<string, string> = {
  Appointment: 'info@spmh.co.ke',
  'Medical Services': 'info@spmh.co.ke',
  'Patient Feedback': 'info@spmh.co.ke',
  Partnership: 'info@spmh.co.ke',
  Other: 'info@spmh.co.ke',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FROM = () =>
  env('APPOINTMENTS_FROM_EMAIL') ??
  "St. Paul's Mission Hospital <info@spmh.co.ke>";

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

    const name = oneLine(fullName ?? '');
    const email = String(emailAddress ?? '')
      .trim()
      .toLowerCase();
    const topic = oneLine(subject ?? '');
    const text = String(message ?? '').trim();
    const phoneClean = String(phone ?? '').trim();

    if (!name || !topic || !text) {
      return json(
        { error: 'Please fill in your name, inquiry type and message.' },
        400,
      );
    }
    // Email is optional, but if it is typed it must be valid
    if (email && !EMAIL_RE.test(email)) {
      return json(
        { error: 'Please enter a valid email address, or leave it blank.' },
        400,
      );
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

    // 1. Save first
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: dbError } = await supabase.from('contact_messages').insert({
      full_name: name,
      email: email || null,
      phone: phoneClean || null,
      subject: topic,
      message: text,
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

    // 2 and 3. Emails. Neither can undo the saved message.
    let receiptSent = false;
    const resendKey = env('RESEND_API_KEY');
    if (resendKey) {
      const resend = new Resend(resendKey);

      // 2. Staff notification
      try {
        const to =
          SUBJECT_ROUTING[topic] ??
          env('CONTACT_RECIPIENT_EMAIL') ??
          'info@spmh.co.ke';
        const cc = env('CONTACT_RECIPIENT_CC');
        const { error: staffErr } = await resend.emails.send({
          from: FROM(),
          to: [to],
          ...(cc ? { cc: [cc] } : {}),
          ...(email ? { replyTo: email } : {}),
          subject: `[SPMH Contact] ${topic} - ${name}`,
          html: `
            <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
              <h2 style="color:#125276;border-bottom:2px solid #860f0f;padding-bottom:10px">New message from the SPMH website</h2>
              <table style="width:100%;border-collapse:collapse;margin-top:20px">
                <tr><td style="padding:8px 0;font-weight:bold">Name:</td><td>${escapeHtml(name)}</td></tr>
                <tr><td style="padding:8px 0;font-weight:bold">Email:</td><td>${email ? escapeHtml(email) : 'Not provided'}</td></tr>
                <tr><td style="padding:8px 0;font-weight:bold">Phone:</td><td>${phoneClean ? escapeHtml(phoneClean) : 'Not provided'}</td></tr>
                <tr><td style="padding:8px 0;font-weight:bold">Subject:</td><td>${escapeHtml(topic)}</td></tr>
              </table>
              <div style="margin-top:20px;padding:16px;background:#f8fafc;border-left:3px solid #125276">
                <p style="margin:0;white-space:pre-wrap">${escapeHtml(text)}</p>
              </div>
            </div>`,
        });
        if (staffErr) console.error('[contact] staff email failed:', staffErr);
      } catch (err: any) {
        console.error('[contact] staff email threw:', err?.message);
      }

      // 3. Receipt to the sender, only when an address was given
      if (email) {
        try {
          const { error: receiptErr } = await resend.emails.send({
            from: FROM(),
            to: [email],
            subject:
              "We have received your message - St. Paul's Mission Hospital",
            html: `
              <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#1e293b">
                <h2 style="color:#125276">Thank you, ${escapeHtml(name)}</h2>
                <p>We have received your message about <strong>${escapeHtml(topic)}</strong>.</p>
                <p><strong>A member of our team will respond within 3 working days.</strong></p>
                <p>If your matter is urgent, or you have a medical emergency, please do not wait for an email.
                Call <strong>+254 111 817 447</strong> or come to the hospital directly. Emergency care is available 24 hours a day.</p>
                <p style="font-size:12px;color:#64748b;margin-top:24px">
                  This is an automated receipt. Please do not share personal health information by email.<br/>
                  St. Paul's Mission Hospital, P.O Box 426, Gov. Cyprian Awiti Street, Homa Bay
                </p>
              </div>`,
          });
          if (receiptErr)
            console.error('[contact] receipt failed:', receiptErr);
          else receiptSent = true;
        } catch (err: any) {
          console.error('[contact] receipt threw:', err?.message);
        }
      }
    } else {
      console.warn(
        '[contact] RESEND_API_KEY not set; message saved, no emails sent',
      );
    }

    return json({ ok: true, receiptSent });
  } catch (err: any) {
    console.error('[contact] unexpected error:', err);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
};
