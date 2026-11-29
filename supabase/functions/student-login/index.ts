// Matric number + password sign-in.
// The browser never learns the internal alias email. Every failure returns the same
// message, so the endpoint cannot be used to discover which matric numbers exist.
import {
  adminClient, allowed, anonClient, clientIp, corsHeaders, json, normalizeMatric,
  passwordOf, readBody, studentEmailDomain, text,
} from "../_shared/common.ts";

const GENERIC = "Invalid matric number or password.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const body = await readBody(req);
  const matric = text(body?.["matricNumber"], 3, 40);
  const password = passwordOf(body?.["password"]);
  if (!matric || !password) return json({ error: GENERIC }, 401);

  const admin = adminClient();
  const normalized = normalizeMatric(matric);
  const withinIp = await allowed(admin, `student-login:ip:${clientIp(req)}`, 30, 600);
  const withinMatric = await allowed(admin, `student-login:matric:${normalized}`, 8, 900);
  if (!withinIp || !withinMatric) {
    return json({ error: "Too many attempts. Please wait a few minutes and try again." }, 429);
  }

  const { data: profile, error: lookupError } = await admin
    .from("profiles")
    .select("id, status")
    .eq("matric_normalized", normalized)
    .eq("role", "student")
    .maybeSingle();
  // Server-side logs only (Dashboard > Edge Functions > student-login > Logs). Never sent to the client.
  if (lookupError) console.error("student-login: profile lookup failed:", lookupError.message);
  else if (!profile) console.error("student-login: no student profile for that matric");

  let aliasEmail: string | null = null;
  if (profile && profile.status === "active") {
    const { data, error: userError } = await admin.auth.admin.getUserById(profile.id);
    if (userError) console.error("student-login: getUserById failed:", userError.message);
    aliasEmail = data?.user?.email ?? null;
  } else if (profile) {
    console.error("student-login: profile status is", profile.status);
  }

  const anon = anonClient();
  if (!aliasEmail) {
    // Spend comparable time on unknown accounts so timing does not reveal them.
    await anon.auth.signInWithPassword({
      email: `none-${crypto.randomUUID()}@${studentEmailDomain()}`,
      password,
    });
    return json({ error: GENERIC }, 401);
  }

  const { data, error } = await anon.auth.signInWithPassword({ email: aliasEmail, password });
  if (error || !data.session) {
    console.error("student-login: password sign-in failed:", error?.message ?? "no session");
    return json({ error: GENERIC }, 401);
  }

  return json({
    session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token },
  });
});
