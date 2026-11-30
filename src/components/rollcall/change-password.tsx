import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth";
import { passwordProblem } from "@/lib/rollcall-validation";
import { supabase } from "@/lib/supabase";

export function ChangePasswordForm() {
  const auth = useAuth();
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const current = String(data.get("current") ?? "");
    const next = String(data.get("next") ?? "");
    const confirm = String(data.get("confirm") ?? "");
    setMessage("");
    setDone(false);

    const email = auth.session?.user.email;
    if (!email) return setMessage("Please sign in again.");
    if (next !== confirm) return setMessage("The new passwords do not match.");
    const problem = passwordProblem(next);
    if (problem) return setMessage(problem);
    if (next === current) return setMessage("Choose a password different from the current one.");

    setBusy(true);
    const check = await supabase.auth.signInWithPassword({ email, password: current });
    if (check.error) {
      setBusy(false);
      return setMessage("Your current password is not correct.");
    }
    const { error } = await supabase.auth.updateUser({ password: next });
    setBusy(false);
    if (error) return setMessage("Could not change your password. Please try again.");
    form.reset();
    setDone(true);
  }

  return (
    <section className="rc-section-block rc-profile-panel">
      <div className="rc-section-title">
        <div>
          <p className="rc-eyebrow">SECURITY</p>
          <h2>Change password</h2>
        </div>
      </div>
      <form onSubmit={(event) => void submit(event)}>
        <div className="rc-profile-grid">
          <label className="rc-field" htmlFor="current-password">
            <span className="rc-label">CURRENT PASSWORD</span>
            <Input id="current-password" name="current" type="password" className="rc-input" autoComplete="current-password" required />
          </label>
          <label className="rc-field" htmlFor="new-password">
            <span className="rc-label">NEW PASSWORD</span>
            <Input id="new-password" name="next" type="password" className="rc-input" autoComplete="new-password" minLength={8} required />
          </label>
          <label className="rc-field" htmlFor="confirm-password">
            <span className="rc-label">CONFIRM NEW PASSWORD</span>
            <Input id="confirm-password" name="confirm" type="password" className="rc-input" autoComplete="new-password" minLength={8} required />
          </label>
        </div>
        {message && (
          <p className="rc-form-notice" role="alert">
            {message}
          </p>
        )}
        {done && <p className="rc-muted-copy">Your password was changed.</p>}
        <div className="rc-code-actions">
          <Button type="submit" className="rc-button rc-button-primary" disabled={busy}>
            {busy ? "Saving…" : "Change password"}
          </Button>
        </div>
      </form>
    </section>
  );
}
