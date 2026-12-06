
import { supabase } from "@/lib/supabase";

async function readError(error: unknown): Promise<string> {
  const context = (error as { context?: unknown } | null)?.context;

  if (context instanceof Response) {
    try {
      const body = (await context.clone().json()) as { error?: unknown };
      if (typeof body.error === "string") return body.error;
    } catch {
      // Use fallback
    }
  }

  return "Could not reach the server. Please try again.";
}

export async function sendDecisionEmail(
  applicationId: string,
  resend = false
): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke(
    "cr-decision-email",
    {
      body: { applicationId, resend },
    }
  );

  if (error) return readError(error);

  if (data?.alreadySent === true) {
    return "Supabase says this decision email was already marked as sent, so it skipped sending.";
  }

  if (data?.ok === true) return null;

  return `Unexpected server response: ${JSON.stringify(data)}`;
}
