import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Brand } from "@/components/rollcall/brand";
import { PasswordInput } from "@/components/rollcall/password-input";
import { stopRecovery } from "@/lib/recovery";
import { isValidEmail, passwordProblem } from "@/lib/rollcall-validation";
import { supabase } from "@/lib/supabase";

type Step = "email" | "code" | "password" | "done";

const COPY: Record<Step, { title: string; body: string }> = {
  email: { title: "Forgot your password?", body: "Enter your email address and we will send you a 6-digit code." },
  code: { title: "Check your email.", body: "If an account exists for this email, we sent a 6-digit code. It expires in 10 minutes." },
  password: { title: "Choose a new password.", body: "Your code was accepted. Set a new password for your account." },
  done: { title: "Password changed.", body: "You can now sign in with your new password." },
};

export function ForgotPasswordView() {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function leave() {
    await supabase.auth.signOut();
    queryClient.clear();
    stopRecovery();
  }

  async function sendCode() {
    const address = email.trim().toLowerCase();
    if (!isValidEmail(address)) {
      setMessage("Enter a valid email address.");
      return;
    }
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.resetPasswordForEmail(address);
    setBusy(false);
    if (error) {
      setMessage(error.status === 429 ? "Too many requests. Please wait a few minutes and try again." : "Could not send the code. Please try again later.");
      return;
    }
    setEmail(address);
    setCode("");
    setStep("code");
    setCooldown(60);
  }

  async function verify() {
    if (!/^\d{6}$/.test(code.trim())) {
      setMessage("Enter the 6-digit code from your email.");
      return;
    }
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: "recovery" });
    setBusy(false);
    if (error) {
      setMessage("That code is invalid or has expired.");
      return;
    }
    setStep("password");
  }

  async function save() {
    if (password !== confirm) {
      setMessage("The passwords do not match.");
      return;
    }
    const problem = passwordProblem(password);
    if (problem) {
      setMessage(problem);
      return;
    }
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      setMessage(error.code === "same_password" ? "Choose a password different from your old one." : "Could not change your password. Please try again.");
      return;
    }
    setStep("done");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (step === "email") void sendCode();
    else if (step === "code") void verify();
    else if (step === "password") void save();
    else void leave();
  }

  const copy = COPY[step];
  return (
    <main className="rc-auth-page">
      <div className="rc-auth-wrap">
        <header className="rc-auth-brand-row">
          <Brand />
        </header>
        <section className="rc-auth-card" aria-labelledby="forgot-heading">
          <div className="rc-auth-content">
            <div className="rc-auth-intro">
              <p className="rc-eyebrow">PASSWORD RESET</p>
              <h1 id="forgot-heading">{copy.title}</h1>
              <p className="rc-muted-copy">{copy.body}</p>
            </div>
            <form className="rc-form" onSubmit={submit}>
              {step === "email" && (
                <label className="rc-field" htmlFor="reset-email">
                  <span className="rc-label">EMAIL ADDRESS</span>
                  <Input id="reset-email" type="email" className="rc-input" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
                </label>
              )}
              {step === "code" && (
                <label className="rc-field" htmlFor="reset-code">
                  <span className="rc-label">6-DIGIT CODE</span>
                  <Input
                    id="reset-code"
                    className="rc-input"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={code}
                    onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                    required
                  />
                </label>
              )}
              {step === "password" && (
                <>
                  <label className="rc-field" htmlFor="reset-password">
                    <span className="rc-label">NEW PASSWORD</span>
                    <PasswordInput id="reset-password" className="rc-input" autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required />
                  </label>
                  <label className="rc-field" htmlFor="reset-confirm">
                    <span className="rc-label">CONFIRM NEW PASSWORD</span>
                    <PasswordInput id="reset-confirm" className="rc-input" autoComplete="new-password" minLength={8} value={confirm} onChange={(event) => setConfirm(event.target.value)} required />
                  </label>
                </>
              )}
              {message && (
                <p className="rc-form-notice" role="alert">
                  {message}
                </p>
              )}
              <div className="rc-code-actions">
                <Button type="submit" className="rc-button rc-button-primary" disabled={busy}>
                  {busy ? "Please wait…" : step === "email" ? "Send code" : step === "code" ? "Verify code" : step === "password" ? "Change password" : "Back to sign in"}
                </Button>
                {step === "code" && (
                  <Button type="button" variant="outline" className="rc-button rc-button-outline" disabled={busy || cooldown > 0} onClick={() => void sendCode()}>
                    {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                  </Button>
                )}
                {step !== "done" && (
                  <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={() => void leave()}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
