import { useState, type FormEvent } from "react";
import { ArrowRight, LockKeyhole, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Brand } from "@/components/rollcall/brand";
import { InstallAppButton } from "@/components/rollcall/install-app-button";
import { PasswordInput } from "@/components/rollcall/password-input";
import { PrivacyNoticeDialog } from "@/components/rollcall/privacy-notice";
import { ROLE_LABELS, type Role } from "@/components/rollcall/model";
import { useAuth } from "@/lib/auth";
import { startRecovery } from "@/lib/recovery";
import { takeSignOutNotice } from "@/lib/idle";
import { isValidEmail, isValidMatric, passwordProblem } from "@/lib/rollcall-validation";

type Props = { role: Role; onRoleChange: (role: Role) => void };
type Mode = "signin" | "create";

export function AuthView({ role, onRoleChange }: Props) {
  const auth = useAuth();
  const [mode, setMode] = useState<Mode>("signin");
  const [notice, setNotice] = useState(() => takeSignOutNotice());
  const [busy, setBusy] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);

  function chooseRole(nextRole: Role) {
    onRoleChange(nextRole);
    setMode("signin");
    setNotice("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return; 
    const form = event.currentTarget;
    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) ?? "").trim();
    const password = String(data.get("password") ?? "");

    if (mode === "create") {
      if (password !== String(data.get("confirmPassword") ?? "")) {
        setNotice("The passwords do not match.");
        return;
      }
      const problem = passwordProblem(password);
      if (problem) {
        setNotice(problem);
        return;
      }
    }

    setBusy(true);
    setNotice("");
    let error: string | null = null;
    try {
      if (mode === "signin") {
        error = role === "student" ? await auth.signInStudent(value("matricNumber"), password) : await auth.signInStaff(value("email"), password);
      } else if (role === "student") {
        if (!isValidMatric(value("matricNumber"))) {
          error = "Enter a valid matric number.";
        } else {
          error = await auth.registerStudent({ fullName: value("fullName"), matricNumber: value("matricNumber"), classCode: value("classCode"), password });
        }
      } else if (!isValidEmail(value("email"))) {
        error = "Enter a valid email address.";
      } else if (!isValidMatric(value("officialId"))) {
        error = "Enter a valid matric / official ID.";
      } else {
        error = await auth.registerCr({
          fullName: value("fullName"),
          email: value("email"),
          officialId: value("officialId"),
          department: value("department"),
          programme: value("programme"),
          level: value("level"),
          academicSession: value("academicSession"),
          semester: value("semester"),
          password,
        });
      }
    } catch {
      error = "Something went wrong. Please try again.";
    }
    setBusy(false);
    if (error) setNotice(error);
    else if (mode === "create") void auth.recordConsent();
  }

  return (
    <main className="rc-auth-page">
      <div className="rc-auth-wrap">
        <header className="rc-auth-brand-row">
          <Brand />
          <InstallAppButton />
        </header>
        <section className="rc-auth-card" aria-labelledby="auth-heading">
          <div className="rc-role-switch" role="tablist" aria-label="Account type">
            {(["student", "cr", "admin"] as const).map((option) => (
              <Button
                key={option}
                type="button"
                variant="ghost"
                role="tab"
                aria-selected={role === option}
                className={`rc-role-tab${role === option ? " is-active" : ""}`}
                onClick={() => chooseRole(option)}
              >
                {option === "cr" ? "Class rep" : option === "admin" ? "Admin" : "Student"}
              </Button>
            ))}
          </div>

          <div className="rc-auth-tabs" role="tablist" aria-label="Sign in or create account">
            <Button
              type="button"
              variant="ghost"
              role="tab"
              aria-selected={mode === "signin"}
              className={`rc-auth-tab${mode === "signin" ? " is-active" : ""}`}
              onClick={() => { setMode("signin"); setNotice(""); }}
            >
              Sign in
            </Button>
            {role !== "admin" && (
              <Button
                type="button"
                variant="ghost"
                role="tab"
                aria-selected={mode === "create"}
                className={`rc-auth-tab${mode === "create" ? " is-active" : ""}`}
                onClick={() => { setMode("create"); setNotice(""); }}
              >
                Create account
              </Button>
            )}
          </div>

          <div className="rc-auth-content">
            <div className="rc-auth-intro">
              <p className="rc-eyebrow">{ROLE_LABELS[role]}</p>
              <h1 id="auth-heading">{mode === "signin" ? "Welcome back." : "Create your account."}</h1>
              <p className="rc-muted-copy">
                {mode === "signin" ? "Sign in to continue to your attendance workspace." : role === "student" ? "Your class representative will verify your registration." : "Your application will require review before access is granted."}
              </p>
            </div>

            <form className="rc-form" onSubmit={submit}>
              {mode === "signin" ? <SignInFields role={role} /> : <RegistrationFields role={role} />}
              {mode === "create" && (
                <label className="rc-consent">
                  <input type="checkbox" name="privacy" required />
                  <span>
                    I have read and agree to the{" "}
                    <button type="button" className="rc-link-button" onClick={() => setShowPrivacy(true)}>
                      Privacy Notice
                    </button>
                    .
                  </span>
                </label>
              )}
              {notice && <p className="rc-form-notice" role="alert">{notice}</p>}
              <Button type="submit" disabled={busy} className="rc-button rc-button-primary rc-submit-button">
                {busy ? "Please wait…" : mode === "signin" ? "Sign in" : role === "student" ? "Create account" : "Submit application"}
                <ArrowRight aria-hidden="true" />
              </Button>
            </form>

            {mode === "signin" && role === "cr" && (
              <p className="rc-muted-copy">
                <button type="button" className="rc-link-button" onClick={startRecovery}>
                  Forgot password?
                </button>
              </p>
            )}

            <div className="rc-connection-note">
              <LockKeyhole aria-hidden="true" />
              <p>Your sign-in is verified securely on the server.</p>
            </div>
          </div>
        </section>
        <footer className="rc-auth-footer"><ShieldCheck aria-hidden="true" /> ROLLCALL PRO <span>·</span> UNIVERSITY ATTENDANCE</footer>
      </div>
      {showPrivacy && <PrivacyNoticeDialog onClose={() => setShowPrivacy(false)} />}
    </main>
  );
}

function SignInFields({ role }: { role: Role }) {
  const identifierLabel = role === "student" ? "MATRIC NUMBER" : "EMAIL ADDRESS";
  const identifierName = role === "student" ? "matricNumber" : "email";
  return (
    <>
      <Field label={identifierLabel} name={identifierName} type={role === "student" ? "text" : "email"} autoComplete="username" required />
      <Field label="PASSWORD" name="password" type="password" autoComplete="current-password" required />
    </>
  );
}

function RegistrationFields({ role }: { role: Role }) {
  if (role === "student") {
    return (
      <>
        <Field label="FULL NAME" name="fullName" autoComplete="name" required />
        <Field label="MATRIC NUMBER" name="matricNumber" required />
        <Field label="CLASS REGISTRATION CODE" name="classCode" required />
        <Field label="PASSWORD" name="password" type="password" autoComplete="new-password" minLength={8} required />
        <Field label="CONFIRM PASSWORD" name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required />
      </>
    );
  }
  if (role === "cr") return (
    <>
      <Field label="FULL NAME" name="fullName" autoComplete="name" required />
      <Field label="EMAIL ADDRESS" name="email" type="email" autoComplete="email" required />
      <Field label="MATRIC / OFFICIAL ID" name="officialId" required />
      <Field label="DEPARTMENT" name="department" required />
      <Field label="PROGRAMME" name="programme" required />
      <Field label="LEVEL" name="level" required />
      <Field label="ACADEMIC SESSION" name="academicSession" required />
      <Field label="SEMESTER" name="semester" required />
      <Field label="PASSWORD" name="password" type="password" autoComplete="new-password" minLength={8} required />
      <Field label="CONFIRM PASSWORD" name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required />
    </>
  );
  return null;
}

function Field({ label, name, type = "text", ...inputProps }: {
  label: string;
  name: string;
  type?: string;
  autoComplete?: string;
  minLength?: number;
  required?: boolean;
}) {
  return (
    <label className="rc-field" htmlFor={`auth-${name}`}>
      <span className="rc-label">{label}</span>
            {type === "password" ? (
        <PasswordInput id={`auth-${name}`} name={name} className="rc-input" {...inputProps} />
      ) : (
        <Input id={`auth-${name}`} name={name} type={type} className="rc-input" {...inputProps} />
      )}
    </label>
  );
}
