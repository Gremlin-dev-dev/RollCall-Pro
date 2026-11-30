// Lets a class representative reset the password of a verified student in THEIR OWN class.
import { createClient } from "npm:@supabase/supabase-js@2";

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

// Unambiguous characters only (no 0/O, 1/l/I).
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

function temporaryPassword(length = 10): string {
  const limit = 256 - (256 % ALPHABET.length);
  let result = "";
  while (result.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    for (const byte of bytes) {
      if (byte < limit && result.length < length) result += ALPHABET[byte % ALPHABET.length];
    }
  }
  return result;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Please sign in again." }, 401);

  let membershipId = "";
  try {
    const body = await req.json();
    membershipId = typeof body?.membershipId === "string" ? body.membershipId : "";
  } catch {
    // handled below
  }
  if (!/^[0-9a-f-]{36}$/i.test(membershipId)) return json({ error: "Invalid request." }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1) Who is calling?
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ error: "Please sign in again." }, 401);
  const crId = userData.user.id;

  // 2) Must be an ACTIVE class representative with a class.
  const { data: cr } = await admin.from("profiles").select("role, status").eq("id", crId).maybeSingle();
  if (!cr || cr.role !== "cr" || cr.status !== "active") {
    return json({ error: "Only an active class representative can reset passwords." }, 403);
  }
  const { data: klass } = await admin.from("class_groups").select("id").eq("cr_id", crId).maybeSingle();
  if (!klass) return json({ error: "You do not manage a class yet." }, 403);

  // 3) Rate limit per class representative.
  const { data: allowed } = await admin.rpc("check_rate_limit", {
    p_bucket: `reset-password:${crId}`,
    p_max: 20,
    p_window_seconds: 3600,
  });
  if (allowed !== true) return json({ error: "Too many resets. Please try again later." }, 429);

  // 4) Student must be in THIS class and verified.
  const { data: membership } = await admin
    .from("student_memberships")
    .select("student_id, status, class_group_id")
    .eq("id", membershipId)
    .maybeSingle();
  if (!membership || membership.class_group_id !== klass.id) {
    return json({ error: "That student is not in your class." }, 404);
  }
  if (membership.status !== "verified") {
    return json({ error: "Only verified students can have their password reset." }, 400);
  }

  // 5) Set a new random temporary password.
  const password = temporaryPassword();
  const { error: updateError } = await admin.auth.admin.updateUserById(membership.student_id, { password });
  if (updateError) return json({ error: "Could not reset the password. Please try again." }, 500);

  await admin.rpc("log_activity", {
    p_actor: crId,
    p_event: "student_password_reset",
    p_details: { student_id: membership.student_id, cr_id: crId },
  });
  await admin.rpc("notify", {
    p_user: membership.student_id,
    p_type: "account_updated",
    p_title: "Password reset",
    p_body: "Your class representative reset your password. Sign in with the temporary password, then change it from your profile.",
    p_data: {},
  });

  return json({ password });
});
