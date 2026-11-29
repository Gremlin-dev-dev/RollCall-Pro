// Student self-registration. The class group is derived on the server from the
// registration code; the client can never choose a class id.
import {
  adminClient, allowed, clientIp, corsHeaders, json, MATRIC_PATTERN, passwordOf, readBody,
  studentEmailDomain, text,
} from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const body = await readBody(req);
  const fullName = text(body?.["fullName"], 2, 120);
  const matric = text(body?.["matricNumber"], 3, 40);
  const classCode = text(body?.["classCode"], 4, 32);
  const password = passwordOf(body?.["password"]);

  if (!fullName || !matric || !MATRIC_PATTERN.test(matric) || !classCode) {
    return json({ error: "Please check your details and try again." }, 400);
  }
  if (!password) return json({ error: "Password must be between 8 and 72 characters." }, 400);

  const admin = adminClient();
  if (!(await allowed(admin, `student-register:ip:${clientIp(req)}`, 10, 3600))) {
    return json({ error: "Too many attempts. Please try again later." }, 429);
  }

  // The code is checked BEFORE the matric number, so outsiders cannot probe for registered matrics.
  const { data: classId } = await admin.rpc("lookup_class_by_code", { p_code: classCode });
  if (!classId) return json({ error: "That class registration code is not valid." }, 400);

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: `${crypto.randomUUID()}@${studentEmailDomain()}`,
    password,
    email_confirm: true,
  });
  if (createError || !created.user) {
    const weak = createError?.message?.toLowerCase().includes("password");
    return json(
      { error: weak ? "Choose a stronger password." : "Could not create the account. Please try again." },
      weak ? 400 : 500,
    );
  }

  const { error: registerError } = await admin.rpc("register_student", {
    p_user_id: created.user.id,
    p_full_name: fullName,
    p_matric: matric,
    p_class_group_id: classId,
  });
  if (registerError) {
    await admin.auth.admin.deleteUser(created.user.id); // never leave an orphaned auth user
    if (registerError.message.includes("MATRIC_TAKEN")) {
      return json({ error: "This matric number is already registered." }, 409);
    }
    return json({ error: "Could not complete registration. Please try again." }, 500);
  }

  return json({ ok: true }, 201);
});
