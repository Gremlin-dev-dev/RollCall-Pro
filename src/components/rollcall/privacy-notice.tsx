import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Brand } from "@/components/rollcall/brand";
import { Dialog } from "@/components/rollcall/records-ui";
import { PRIVACY_SECTIONS, PRIVACY_VERSION } from "@/lib/privacy";

export function PrivacyNoticeBody() {
  return (
    <div className="rc-privacy">
      {PRIVACY_SECTIONS.map((section) => (
        <section key={section.heading}>
          <h3>{section.heading}</h3>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </section>
      ))}
    </div>
  );
}

export function PrivacyNoticeDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Privacy Notice" eyebrow={`VERSION ${PRIVACY_VERSION}`} onClose={onClose}>
      <div className="rc-privacy-scroll">
        <PrivacyNoticeBody />
      </div>
      <div className="rc-dialog-actions">
        <Button type="button" className="rc-button rc-button-primary" onClick={onClose}>
          Close
        </Button>
      </div>
    </Dialog>
  );
}

/** Shown once to anyone who has not accepted the current version of the notice. */
export function PrivacyConsentView({ onAccept, onSignOut }: { onAccept: () => Promise<string | null>; onSignOut: () => void }) {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function accept() {
    setBusy(true);
    setMessage("");
    const error = await onAccept();
    setBusy(false);
    if (error) setMessage(error);
  }

  return (
    <main className="rc-auth-page">
      <div className="rc-auth-wrap">
        <header className="rc-auth-brand-row">
          <Brand />
        </header>
        <section className="rc-auth-card" aria-labelledby="consent-heading">
          <div className="rc-auth-content">
            <div className="rc-auth-intro">
              <p className="rc-eyebrow">PRIVACY</p>
              <h1 id="consent-heading">Before you continue.</h1>
              <p className="rc-muted-copy">Please read how RollCall Pro uses your information.</p>
            </div>
            <div className="rc-privacy-scroll">
              <PrivacyNoticeBody />
            </div>
            <label className="rc-consent">
              <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
              <span>I have read and agree to the Privacy Notice.</span>
            </label>
            {message && (
              <p className="rc-form-notice" role="alert">
                {message}
              </p>
            )}
            <div className="rc-code-actions">
              <Button type="button" className="rc-button rc-button-primary" disabled={!checked || busy} onClick={() => void accept()}>
                {busy ? "Saving…" : "Agree and continue"}
              </Button>
              <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={onSignOut}>
                Sign out
              </Button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
