import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Brand } from "@/components/rollcall/brand";
import { FormField } from "@/components/rollcall/records-ui";
import type { Profile } from "@/lib/auth";
import { useConfirm } from "@/lib/confirm";
import { isValidMatric } from "@/lib/rollcall-validation";
import { supabase } from "@/lib/supabase";

type Props = { profile: Profile; reason: string | null; onDone: () => void; onSignOut: () => void };

export function ReapplyView({ profile, reason, onDone, onSignOut }: Props) {
  const confirmAction = useConfirm();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? "").trim();
    const fields = {
      p_full_name: value("fullName"),
      p_official_id: value("officialId"),
      p_department: value("department"),
      p_programme: value("programme"),
      p_level: value("level"),
      p_academic_session: value("academicSession"),
      p_semester: value("semester"),
    };
    if (Object.values(fields).some((entry) => !entry)) {
      setMessage("Please complete every field.");
      return;
    }
    if (!isValidMatric(fields.p_official_id)) {
      setMessage("Enter a valid matric / official ID.");
      return;
    }
    const accepted = await confirmAction({
      title: "Submit your application again?",
      message: "The administrator will review your corrected details.",
      confirmLabel: "Submit application",
    });
    if (!accepted) return;

    setBusy(true);
    setMessage("");
    const { error } = await supabase.rpc("reapply_cr_application", fields);
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    onDone();
  }

  return (
    <main className="rc-auth-page">
      <div className="rc-auth-wrap">
        <header className="rc-auth-brand-row">
          <Brand />
        </header>
        <section className="rc-auth-card" aria-labelledby="reapply-heading">
          <div className="rc-auth-content">
            <div className="rc-auth-intro">
              <p className="rc-eyebrow">APPLICATION</p>
              <h1 id="reapply-heading">Application not approved.</h1>
              <p className="rc-muted-copy">Check your details, correct anything that is wrong, and apply again.</p>
            </div>
            {reason && <p className="rc-form-notice">Reason given: {reason}</p>}
            <form className="rc-form" onSubmit={(event) => void submit(event)}>
              <FormField label="FULL NAME" name="fullName" defaultValue={profile.full_name} />
              <FormField label="MATRIC / OFFICIAL ID" name="officialId" defaultValue={profile.matric_number ?? ""} />
              <FormField label="DEPARTMENT" name="department" defaultValue={profile.department ?? ""} />
              <FormField label="PROGRAMME" name="programme" defaultValue={profile.programme ?? ""} />
              <FormField label="LEVEL" name="level" defaultValue={profile.level ?? ""} />
              <FormField label="ACADEMIC SESSION" name="academicSession" defaultValue={profile.academic_session ?? ""} />
              <FormField label="SEMESTER" name="semester" defaultValue={profile.semester ?? ""} />
              {message && (
                <p className="rc-form-notice" role="alert">
                  {message}
                </p>
              )}
              <div className="rc-code-actions">
                <Button type="submit" className="rc-button rc-button-primary" disabled={busy}>
                  {busy ? "Submitting…" : "Apply again"}
                </Button>
                <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={onSignOut}>
                  Sign out
                </Button>
              </div>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
