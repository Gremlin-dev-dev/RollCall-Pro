// Device binding with passkeys (WebAuthn).
// Actions: register-options, register-verify, auth-options, submit.
// Self-contained single file, so it can be pasted into the Supabase dashboard editor.
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "npm:@simplewebauthn/server@13";

const RP_ID = Deno.env.get("PASSKEY_RP_ID") ?? "rollcallpro.vercel.app";
const ORIGIN = Deno.env.get("PASSKEY_ORIGIN") ?? "https://rollcallpro.vercel.app";
const RP_NAME = "RollCall Pro";
const CHALLENGE_MS = 5 * 60 * 1000;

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

function fromB64u(value: string): Uint8Array {
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

function toB64u(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Please sign in again." }, 401);

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) ?? {};
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const action = typeof body.action === "string" ? body.action : "";

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Who is calling? Must be an active student.
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ error: "Please sign in again." }, 401);
  const userId = userData.user.id;
  const { data: profile } = await admin.from("profiles").select("role, status, full_name, matric_number").eq("id", userId).maybeSingle();
  if (!profile || profile.role !== "student" || profile.status !== "active") {
    return json({ error: "Only students can use this." }, 403);
  }

  const { data: allowed } = await admin.rpc("check_rate_limit", { p_bucket: `passkey:${userId}`, p_max: 40, p_window_seconds: 600 });
  if (allowed !== true) return json({ error: "Too many attempts. Please wait a few minutes." }, 429);

  const cutoff = new Date(Date.now() - CHALLENGE_MS).toISOString();
  await admin.from("webauthn_challenges").delete().lt("created_at", new Date(Date.now() - 2 * CHALLENGE_MS).toISOString());

  async function takeChallenge(purpose: "register" | "authenticate"): Promise<string | null> {
    const { data } = await admin
      .from("webauthn_challenges")
      .select("id, challenge")
      .eq("student_id", userId)
      .eq("purpose", purpose)
      .gte("created_at", cutoff)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!data) return null;
    await admin.from("webauthn_challenges").delete().eq("id", data.id); // single use
    return data.challenge as string;
  }

  /* ---------- 1. Start registering a device ---------- */
  if (action === "register-options") {
    const { data: devices } = await admin
      .from("student_devices")
      .select("credential_id, transports, status")
      .eq("student_id", userId)
      .in("status", ["active", "pending"]);
    const list = devices ?? [];
    if (list.some((device) => device.status === "pending")) {
      return json({ error: "You already have a device request waiting for your class representative." }, 409);
    }
    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID: RP_ID,
      userName: profile.matric_number ?? userId,
      userDisplayName: profile.full_name,
      userID: new TextEncoder().encode(userId),
      attestationType: "none",
      excludeCredentials: list.map((device) => ({ id: device.credential_id, transports: device.transports ?? undefined })),
      authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "required" },
      timeout: 120000,
    });
    await admin.from("webauthn_challenges").insert({ student_id: userId, challenge: options.challenge, purpose: "register" });
    return json({ options });
  }

  /* ---------- 2. Finish registering a device ---------- */
  if (action === "register-verify") {
    const challenge = await takeChallenge("register");
    if (!challenge) return json({ error: "The setup expired. Please try again." }, 400);
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: body.credential as never,
        expectedChallenge: challenge,
        expectedOrigin: ORIGIN,
        expectedRPID: RP_ID,
        requireUserVerification: true,
      });
    } catch {
      return json({ error: "We could not verify this device. Please try again." }, 400);
    }
    if (!verification.verified || !verification.registrationInfo) {
      return json({ error: "We could not verify this device. Please try again." }, 400);
    }
    const { credential } = verification.registrationInfo;

    const { data: active } = await admin.from("student_devices").select("id").eq("student_id", userId).eq("status", "active").maybeSingle();
    const status = active ? "pending" : "active";
    const label = typeof body.label === "string" ? body.label.slice(0, 80) : null;

    const { error: insertError } = await admin.from("student_devices").insert({
      student_id: userId,
      credential_id: credential.id,
      public_key: toB64u(credential.publicKey),
      counter: credential.counter,
      transports: credential.transports ?? null,
      label,
      status,
    });
    if (insertError) return json({ error: "This device could not be registered. It may already be in use." }, 409);

    if (status === "pending") {
      const { data: membership } = await admin
        .from("student_memberships")
        .select("class_groups(cr_id)")
        .eq("student_id", userId)
        .maybeSingle();
      const group = membership?.class_groups as { cr_id: string } | { cr_id: string }[] | null | undefined;
      const crId = Array.isArray(group) ? group[0]?.cr_id : group?.cr_id;
      if (crId) {
        await admin.rpc("notify", {
          p_user: crId,
          p_type: "account_updated",
          p_title: "Device change request",
          p_body: `${profile.full_name} asked to use a new device for attendance.`,
          p_data: {},
        });
      }
    }
    await admin.rpc("log_activity", {
      p_actor: userId,
      p_event: status === "active" ? "device_registered" : "device_change_requested",
      p_details: { student_id: userId },
    });
    return json({ status });
  }

  /* ---------- 3. Ask the phone to prove it is the registered device ---------- */
  if (action === "auth-options") {
    const { data: device } = await admin
      .from("student_devices")
      .select("credential_id, transports")
      .eq("student_id", userId)
      .eq("status", "active")
      .maybeSingle();
    if (!device) {
      return json({ error: "This device is not registered yet. Open Profile and tap Set up this device." }, 409);
    }
    const options = await generateAuthenticationOptions({
      rpID: RP_ID,
      allowCredentials: [{ id: device.credential_id, transports: device.transports ?? undefined }],
      userVerification: "required",
      timeout: 120000,
    });
    await admin.from("webauthn_challenges").insert({ student_id: userId, challenge: options.challenge, purpose: "authenticate" });
    return json({ options });
  }

  /* ---------- 4. Verify the device, then record attendance ---------- */
  if (action === "submit") {
    const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    const accuracy = Number(body.accuracy);
    if (!UUID.test(sessionId) || !Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(accuracy)) {
      return json({ error: "Invalid request." }, 400);
    }
    // The location reading must be recent. This blocks old, saved readings being replayed.
    const positionTime = Number(body.positionTime);
    if (!Number.isFinite(positionTime) || Math.abs(Date.now() - positionTime) > 180_000) {
      return json({
        ok: false,
        code: "stale_location",
        message: "Your location reading is out of date, or your phone's clock is wrong. Check your date and time settings and try again.",
      });
    }
    const pin = typeof body.pin === "string" && body.pin ? body.pin : null;
    const qrToken = typeof body.qrToken === "string" && body.qrToken ? body.qrToken : null;

    const failure = (message: string) => json({ ok: false, code: "device_check_failed", message });

    const { data: device } = await admin
      .from("student_devices")
      .select("id, credential_id, public_key, counter, transports")
      .eq("student_id", userId)
      .eq("status", "active")
      .maybeSingle();
    if (!device) return json({ ok: false, code: "no_device", message: "This device is not registered yet. Open Profile and tap Set up this device." });

    const challenge = await takeChallenge("authenticate");
    if (!challenge) return failure("The device check expired. Please try again.");

    const assertion = body.assertion as { id?: string } | undefined;
    if (!assertion || assertion.id !== device.credential_id) {
      return failure("This is not your registered device. If you changed phones, open Profile and request a device change.");
    }

    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response: assertion as never,
        expectedChallenge: challenge,
        expectedOrigin: ORIGIN,
        expectedRPID: RP_ID,
        credential: {
          id: device.credential_id,
          publicKey: fromB64u(device.public_key),
          counter: Number(device.counter),
          transports: device.transports ?? undefined,
        },
        requireUserVerification: true,
      });
    } catch {
      return failure("We could not verify this device. Please try again.");
    }
    if (!verification.verified) return failure("We could not verify this device. Please try again.");

    await admin
      .from("student_devices")
      .update({ counter: verification.authenticationInfo.newCounter, last_used_at: new Date().toISOString() })
      .eq("id", device.id);

    const { data, error } = await admin.rpc("submit_attendance_for", {
      p_student_id: userId,
      p_session_id: sessionId,
      p_pin: pin,
      p_qr_token: qrToken,
      p_lat: lat,
      p_lng: lng,
      p_accuracy: accuracy,
    });
    if (error) return json({ error: "Could not record attendance. Please try again." }, 500);
    return json(data);
  }

  return json({ error: "Unknown action." }, 400);
});
