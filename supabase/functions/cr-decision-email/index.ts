// Emails a class representative about the decision on their application (approved or rejected).
// Only the administrator can call it. It reads the decision from the database, so the caller cannot fake it.
// Self-contained single file, so it can be pasted into the Supabase dashboard editor.
// Secrets needed: BREVO_API_KEY and MAIL_FROM_EMAIL (a sender verified in Brevo).
// Optional: MAIL_FROM_NAME (default "RollCall Pro"), SITE_URL (default https://rollcallpro.vercel.app).
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE_URL = Deno.env.get("SITE_URL") ?? "https://rollcallpro.vercel.app";
const FROM_NAME = Deno.env.get("MAIL_FROM_NAME") ?? "RollCall Pro";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function layout(inner: string): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#191512">${inner}<p style="margin-top:28px;color:#6b655e;font-size:13px">If you did not apply to RollCall Pro, you can ignore this email.</p></div>`;
}

const button = (label: string) =>
  `<p><a href="${SITE_URL}" style="display:inline-block;padding:12px 20px;background:#191512;color:#ffffff;text-decoration:none">${label}</a></p>`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Please sign in again." }, 401);

  let applicationId = "";
  let resend = false;
  try {
    const body = await req.json();
    applicationId = typeof body?.applicationId === "string" ? body.applicationId : "";
    resend = body?.resend === true;
  } catch {
    // handled below
  }
  if (!UUID.test(applicationId)) return json({ error: "Invalid request." }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Only the administrator may send these emails.
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ error: "Please sign in again." }, 401);
  const { data: caller } = await admin.from("profiles").select("role, status").eq("id", userData.user.id).maybeSingle();
  if (!caller || caller.role !== "admin" || caller.status !== "active") return json({ error: "Only the administrator can do this." }, 403);

  const { data: allowed } = await admin.rpc("check_rate_limit", { p_bucket: `decision-email:${userData.user.id}`, p_max: 60, p_window_seconds: 3600 });
  if (allowed !== true) return json({ error: "Too many emails. Please try again later." }, 429);

  const apiKey = Deno.env.get("BREVO_API_KEY");
  const fromEmail = Deno.env.get("MAIL_FROM_EMAIL");
  if (!apiKey || !fromEmail) {
    return json({ error: "Email sending is not set up yet. Add the BREVO_API_KEY and MAIL_FROM_EMAIL secrets." }, 500);
  }

  const { data: application } = await admin
    .from("cr_applications")
    .select("id, status, rejection_reason, decision_emailed_at, applicant:profiles!applicant_id(full_name, email)")
    .eq("id", applicationId)
    .maybeSingle();
  if (!application) return json({ error: "Application not found." }, 404);
  if (application.status === "pending") return json({ error: "This application has not been decided yet." }, 409);

  const person = (Array.isArray(application.applicant) ? application.applicant[0] : application.applicant) as { full_name: string; email: string | null } | null;
  if (!person?.email) return json({ error: "This applicant has no email address." }, 400);
  if (application.decision_emailed_at && !resend) return json({ ok: true, alreadySent: true });

  const name = person.full_name;
  const approved = application.status === "approved";
  const reason = application.rejection_reason ?? "";

  const subject = approved ? "Your RollCall Pro application was approved" : "Your RollCall Pro application was not approved";
  const html = approved
    ? layout(
        `<h2 style="margin:0 0 12px">Welcome to RollCall Pro, ${esc(name)}</h2>
         <p>Your class representative application has been <strong>approved</strong>.</p>
         <p>You can now sign in with the email address and password you registered with, then set up your class.</p>
         ${button("Sign in to RollCall Pro")}`,
      )
    : layout(
        `<h2 style="margin:0 0 12px">Hello ${esc(name)}</h2>
         <p>Your class representative application was <strong>not approved</strong>.</p>
         ${reason ? `<p><strong>Reason:</strong> ${esc(reason)}</p>` : ""}
         <p>You can sign in, correct your details, and apply again.</p>
         ${button("Sign in to RollCall Pro")}`,
      );
  const text = approved
    ? `Welcome to RollCall Pro, ${name}.\n\nYour class representative application has been approved. You can now sign in with the email address and password you registered with, then set up your class.\n\n${SITE_URL}`
    : `Hello ${name},\n\nYour class representative application was not approved.${reason ? `\nReason: ${reason}` : ""}\n\nYou can sign in, correct your details, and apply again.\n\n${SITE_URL}`;

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: FROM_NAME, email: fromEmail },
      to: [{ email: person.email, name }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
  });
  if (!response.ok) {
    console.error("cr-decision-email: Brevo refused the email:", response.status, await response.text());
    return json({ error: "The email service refused the message. Check the Brevo key, the sender address, and the function logs." }, 502);
  }

  await admin.from("cr_applications").update({ decision_emailed_at: new Date().toISOString() }).eq("id", application.id);
  return json({ ok: true });
});
