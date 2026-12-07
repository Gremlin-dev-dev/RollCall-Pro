import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** Service-role client: full access. Used ONLY inside Edge Functions, never sent to the browser. */
export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Anon client used to perform a normal password sign-in on the server. */
export function anonClient(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function clientIp(req: Request): string {
  // cf-connecting-ip is set by the platform and cannot be forged by the caller.
  // x-forwarded-for can carry made-up entries at the front, so only its LAST entry is trusted.
  const trusted = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip");
  if (trusted) return trusted.trim();
  const forwarded = req.headers.get("x-forwarded-for")?.split(",").map((part) => part.trim()).filter(Boolean);
  return forwarded?.[forwarded.length - 1] ?? "unknown";
}

export async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const raw = await req.text();
    if (raw.length > 10_000) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Trimmed string within [min, max] characters, or null. */
export function text(value: unknown, min: number, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length >= min && trimmed.length <= max ? trimmed : null;
}

export function passwordOf(value: unknown): string | null {
  return typeof value === "string" && value.length >= 8 && value.length <= 72 ? value : null;
}

export function normalizeMatric(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

export const MATRIC_PATTERN = /^[A-Za-z0-9][A-Za-z0-9\/._\- ]{2,39}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Fails closed: if the limiter itself errors, the request is refused. */
export async function allowed(
  admin: SupabaseClient,
  bucket: string,
  max: number,
  windowSeconds: number,
): Promise<boolean> {
  const { data, error } = await admin.rpc("check_rate_limit", {
    p_bucket: bucket,
    p_max: max,
    p_window_seconds: windowSeconds,
  });
  return !error && data === true;
}

export function studentEmailDomain(): string {
  return Deno.env.get("STUDENT_EMAIL_DOMAIN") ?? "students.rollcall.invalid";
}
