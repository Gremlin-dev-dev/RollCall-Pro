import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/rollcall/records-ui";
import type { SessionRow } from "@/lib/cr-data";
import { sessionLink } from "@/lib/deeplink";

function timeText(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function messageFor(session: SessionRow, includePin: boolean): string {
  const lines = [`Attendance is open for ${session.course_code} (${session.title}).`];
  if (session.venue) lines.push(`Venue: ${session.venue}`);
  lines.push(`Time: ${timeText(session.starts_at)} – ${timeText(session.ends_at)}`);
  if (session.method !== "qr") lines.push(includePin ? "The PIN is already filled in when you open the link." : "Enter the PIN from your class representative.");
  if (session.method !== "pin") lines.push("Scan the QR code shown by your class representative.");
  lines.push("Then confirm with your phone's fingerprint, face unlock, PIN or pattern.");
  return lines.join("\n");
}

/** Share a link that opens the student's check-in for this session (WhatsApp, Snapchat, anywhere). */
export function ShareSessionDialog({ session, onClose }: { session: SessionRow; onClose: () => void }) {
  const [includePin, setIncludePin] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState("");

  const canIncludePin = session.method !== "qr" && Boolean(session.pin);
  const withPin = includePin && canIncludePin;
  const url = sessionLink(session.id, withPin ? session.pin : null);
  const text = messageFor(session, withPin);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function share() {
    setMessage("");
    try {
      await navigator.share({ title: `Attendance: ${session.course_code}`, text, url });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setMessage("Could not open the share menu. Use Copy instead.");
    }
  }

  async function copy() {
    setMessage("");
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setCopied(true);
    } catch {
      setMessage("Could not copy automatically. Select the message and copy it manually.");
    }
  }

  return (
    <Dialog title={`Share ${session.course_code} · ${session.title}`} eyebrow="SHARE CHECK-IN LINK" onClose={onClose}>
      <p className="rc-muted-copy">Students who open the link go straight to this session's check-in. They still confirm with their registered phone and pass the location check.</p>
      {session.method !== "pin" && <p className="rc-muted-copy">The QR code is never put in a link. Students scan it from your screen in the room.</p>}
      {canIncludePin && (
        <>
          <label className="rc-consent">
            <input type="checkbox" checked={includePin} onChange={(event) => setIncludePin(event.target.checked)} />
            <span>Fill in the PIN for students (less secure)</span>
          </label>
          {includePin && <p className="rc-form-notice">Anyone in the chat can then check in, even if they are not in class. Only the location check stops them. Leave this off and read the PIN out in class for stronger attendance.</p>}
        </>
      )}
      <label className="rc-field" htmlFor="share-preview">
        <span className="rc-label">MESSAGE</span>
        <textarea id="share-preview" className="rc-textarea" rows={7} readOnly value={`${text}\n${url}`} onFocus={(event) => event.currentTarget.select()} />
      </label>
      {message && (
        <p className="rc-form-notice" role="alert">
          {message}
        </p>
      )}
      <div className="rc-dialog-actions">
        <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={onClose}>
          Close
        </Button>
        <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy"}
        </Button>
        {canShare && (
          <Button type="button" className="rc-button rc-button-primary" onClick={() => void share()}>
            Share
          </Button>
        )}
      </div>
    </Dialog>
  );
}
