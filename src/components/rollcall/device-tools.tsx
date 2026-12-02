import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Brand } from "@/components/rollcall/brand";
import { formatDate, formatDateTime } from "@/lib/format";
import { passkeySupport, registerPasskey, useStudentDevices } from "@/lib/passkey";

const NO_SUPPORT =
  "This phone cannot create a passkey. Turn on a screen lock (fingerprint, face, PIN or pattern) in your phone settings and try again. If that is not possible, ask your class representative to mark your attendance.";

function useSupport(): boolean | null {
  const [supported, setSupported] = useState<boolean | null>(null);
  useEffect(() => {
    void passkeySupport().then(setSupported);
  }, []);
  return supported;
}

/** Full-page step after the photo: register this phone. Can be skipped for now. */
export function DeviceSetupView({ onDone, onSkip, onSignOut }: { onDone: () => void; onSkip: () => void; onSignOut: () => void }) {
  const supported = useSupport();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function setup() {
    setBusy(true);
    setMessage("");
    try {
      await registerPasskey();
      onDone();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="rc-auth-page">
      <div className="rc-auth-wrap">
        <header className="rc-auth-brand-row">
          <Brand />
        </header>
        <section className="rc-auth-card" aria-labelledby="device-heading">
          <div className="rc-auth-content">
            <div className="rc-auth-intro">
              <p className="rc-eyebrow">SECURITY</p>
              <h1 id="device-heading">Secure this device.</h1>
              <p className="rc-muted-copy">
                Register this phone as your attendance device. To mark attendance later, you will confirm with your phone's fingerprint, face unlock, PIN or pattern. Nobody else can mark attendance for you.
              </p>
            </div>
            {supported === false && <p className="rc-form-notice">{NO_SUPPORT}</p>}
            {message && (
              <p className="rc-form-notice" role="alert">
                {message}
              </p>
            )}
            <div className="rc-code-actions">
              <Button type="button" className="rc-button rc-button-primary" disabled={busy || supported === false} onClick={() => void setup()}>
                {busy ? "Waiting for your phone…" : "Set up this device"}
              </Button>
              <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={onSkip}>
                Not now
              </Button>
              <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={onSignOut}>
                Sign out
              </Button>
            </div>
            <p className="rc-muted-copy">You will need this before you can mark attendance.</p>
          </div>
        </section>
      </div>
    </main>
  );
}

/** Student profile page: shows the registered device, and lets them set up or request a change. */
export function DeviceSection() {
  const queryClient = useQueryClient();
  const devices = useStudentDevices(true);
  const supported = useSupport();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const rows = devices.data ?? [];
  const active = rows.find((device) => device.status === "active");
  const pending = rows.find((device) => device.status === "pending");

  async function setup() {
    setBusy(true);
    setMessage("");
    try {
      const status = await registerPasskey();
      await queryClient.invalidateQueries({ queryKey: ["student", "devices"] });
      setMessage(status === "active" ? "This device is now registered." : "Request sent. Your class representative must approve it before this device can mark attendance.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rc-section-block rc-profile-panel">
      <div className="rc-section-title">
        <div>
          <p className="rc-eyebrow">SECURITY</p>
          <h2>Attendance device</h2>
        </div>
      </div>
      {devices.isLoading ? (
        <p className="rc-muted-copy">Loading…</p>
      ) : devices.error ? (
        <p className="rc-form-notice" role="alert">
          Your device details could not be loaded. {devices.error.message}
        </p>
      ) : (
        <>
          {active ? (
            <p className="rc-muted-copy">
              Registered device: <strong>{active.label ?? "Device"}</strong>. Added {formatDate(active.decided_at ?? active.created_at)}
              {active.last_used_at ? `, last used ${formatDateTime(active.last_used_at)}` : ""}.
            </p>
          ) : (
            <p className="rc-muted-copy">No device is registered yet. You need one to mark attendance.</p>
          )}
          {pending && (
            <p className="rc-muted-copy">
              Waiting for your class representative to approve <strong>{pending.label ?? "your new device"}</strong>.
            </p>
          )}
          {supported === false && <p className="rc-form-notice">{NO_SUPPORT}</p>}
          {message && (
            <p className="rc-form-notice" role="status">
              {message}
            </p>
          )}
          {!pending && (
            <div className="rc-code-actions">
              <Button type="button" variant="outline" className="rc-button rc-button-outline" disabled={busy || supported === false} onClick={() => void setup()}>
                {busy ? "Waiting for your phone…" : active ? "Request device change (use this device)" : "Set up this device"}
              </Button>
            </div>
          )}
          {active && !pending && <p className="rc-muted-copy">Changing phones? Sign in on the new phone and tap the button above. Your class representative approves it, and your old phone then stops working for attendance.</p>}
        </>
      )}
    </section>
  );
}
