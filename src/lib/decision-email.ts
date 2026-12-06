import { supabase } from "@/lib/supabase";

async function readError(error: unknown): Promise<string> {
  const context = (error as { context?: unknown } | null)?.context;
  if (context instanceof Response) {
    try {
      const body = (await context.clone().json()) as { error?: unknown };
      if (typeof body.error === "string") return body.error;
    } catch {
      // use the fallback
    }
  }
  return "Could not reach the server. Please try again.";
}

/** Emails the CR about the decision on their application. Resolves to an error message, or null when it was sent. */
export async function sendDecisionEmail(applicationId: string, resend = false): Promise<string | null> {
  const { error } = await supabase.functions.invoke("cr-decision-email", { body: { applicationId, resend } });
  return error ? readError(error) : null;
}
