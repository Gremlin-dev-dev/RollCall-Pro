import { useMutation } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

async function readError(error: unknown): Promise<string> {
  const context = (error as { context?: unknown } | null)?.context;
  if (context instanceof Response) {
    try {
      const body = (await context.clone().json()) as { error?: unknown };
      if (typeof body.error === "string") return body.error;
    } catch {
      // fall through
    }
  }
  return "Could not reach the server. Please try again.";
}

/** Asks the server to reset a verified student's password; resolves to the temporary password. */
export function useResetStudentPassword() {
  return useMutation({
    mutationFn: async (membershipId: string): Promise<string> => {
      const { data, error } = await supabase.functions.invoke("reset-student-password", { body: { membershipId } });
      if (error) throw new Error(await readError(error));
      const password = (data as { password?: string } | null)?.password;
      if (!password) throw new Error("No password was returned. Please try again.");
      return password;
    },
  });
}
