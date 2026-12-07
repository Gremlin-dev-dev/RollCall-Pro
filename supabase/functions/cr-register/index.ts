// Class representative application. Creates the auth user, a PENDING profile (no role)
// and a pending application. Nothing here can grant the CR role; only an administrator can.
import {
  adminClient, allowed, clientIp, corsHeaders, EMAIL_PATTERN, json, MATRIC_PATTERN, passwordOf,
  readBody, text,
} from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const body = await readBody(req);
  const fullName = text(body?.["fullName"], 2, 120);
  const email = text(body?.["email"], 5, 254)?.toLowerCase() ?? null;
  const officialId = text(body?.["officialId"], 3, 40);
  const department = text(body?.["department"], 2, 120);
  const programme = text(body?.["programme"], 2, 120);
  const level = text(body?.["level"], 1, 40);
  const academicSession = text(body?.["academicSession"], 3, 40);
  const semester = text(body?.["semester"], 1, 40);
  const password = passwordOf(body?.["password"]);

  if (
    !fullName || !email || !EMAIL_PATTERN.test(email) || !officialId || !MATRIC_PATTERN.test(officialId) ||
    !department || !programme || !level || !academicSession || !semester
  ) {
    return json({ error: "Please check your details and try again." }, 400);
  }
  if (!password) return json({ error: "Password must be between 8 and 72 characters." }, 400);

  const admin = adminClient();
  if (!(await allowed(admin, `cr-register:ip:${clientIp(req)}`, 5, 3600))) {
    return json({ error: "Too many attempts. Please try again later." }, 429);
  }

    // A second, shared limit: even if someone hides their address, the administrator's queue cannot be flooded.
  if (!(await allowed(admin, "cr-register:all", 30, 3600))) {
    return json({ error: "Too many applications right now. Please try again later." }, 429);
  }
  
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createError || !created.user) {
    const message = createError?.message?.toLowerCase() ?? "";
    if (createError?.code === "email_exists" || message.includes("already")) {
      return json({ error: "An account with this email already exists." }, 409);
    }
    if (message.includes("password")) return json({ error: "Choose a stronger password." }, 400);
    return json({ error: "Could not create the account. Please try again." }, 500);
  }

  const { error: registerError } = await admin.rpc("register_cr_applicant", {
    p_user_id: created.user.id,
    p_full_name: fullName,
    p_email: email,
    p_official_id: officialId,
    p_department: department,
    p_programme: programme,
    p_level: level,
    p_academic_session: academicSession,
    p_semester: semester,
  });
  if (registerError) {
    await admin.auth.admin.deleteUser(created.user.id);
    if (registerError.message.includes("MATRIC_TAKEN")) {
      return json({ error: "This matric / official ID is already registered." }, 409);
    }
    if (registerError.message.includes("EMAIL_TAKEN")) {
      return json({ error: "An account with this email already exists." }, 409);
    }
    return json({ error: "Could not submit your application. Please try again." }, 500);
  }

  return json({ ok: true }, 201);
});
