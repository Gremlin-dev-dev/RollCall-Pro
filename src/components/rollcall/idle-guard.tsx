import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { Role } from "@/components/rollcall/model";
import { Dialog } from "@/components/rollcall/records-ui";

const KEY = "rollcall.last-activity";
const WARNING_MS = 60_000;

/**
 * How long someone can sit idle before being signed out. Administrators and class representatives
 * can change a lot, so theirs is short. Students stay longer: they cannot mark attendance without
 * their registered phone anyway.
 */
const LIMIT_MINUTES: Record<Role, number> = { admin: 15, cr: 30, student: 12 * 60 };

let memoryLast = Date.now();

function readLast(): number {
  try {
    const value = Number(localStorage.getItem(KEY));
    if (Number.isFinite(value) && value > 0) return value;
  } catch {
    // fall back to memory
  }
  return memoryLast;
}

function writeLast(): void {
  memoryLast = Date.now();
  try {
    localStorage.setItem(KEY, String(memoryLast));
  } catch {
    // memory is enough for one tab
  }
}

/** Signs the person out after a period without activity. All open tabs share the same clock. */
export function IdleGuard({ role, onTimeout }: { role: Role; onTimeout: () => void }) {
  const limit = LIMIT_MINUTES[role] * 60_000;
  const timeoutRef = useRef(onTimeout);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    timeoutRef.current = onTimeout;
  }, [onTimeout]);

  useEffect(() => {
    writeLast();
    let lastWrite = Date.now();
    let fired = false;

    const onActivity = () => {
      const now = Date.now();
      if (now - lastWrite > 5_000) {
        lastWrite = now;
        writeLast();
      }
    };
    const events = ["pointerdown", "keydown", "touchstart", "scroll", "wheel"] as const;
    for (const name of events) window.addEventListener(name, onActivity, { passive: true });

    function check() {
      if (fired) return;
      const remaining = limit - (Date.now() - readLast());
      if (remaining <= 0) {
        fired = true;
        timeoutRef.current();
        return;
      }
      setSecondsLeft(remaining <= WARNING_MS ? Math.ceil(remaining / 1000) : null);
    }

    const timer = window.setInterval(check, 1000);
    document.addEventListener("visibilitychange", check);
    return () => {
      for (const name of events) window.removeEventListener(name, onActivity);
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(timer);
    };
  }, [limit]);

  if (secondsLeft === null) return null;

  function stay() {
    writeLast();
    setSecondsLeft(null);
  }

  return (
    <Dialog title="Still there?" eyebrow="SECURITY" onClose={stay}>
      <p className="rc-muted-copy">
        For your security you will be signed out in <strong>{secondsLeft} seconds</strong> because there has been no activity.
      </p>
      <div className="rc-dialog-actions">
        <Button type="button" className="rc-button rc-button-primary" onClick={stay}>
          Stay signed in
        </Button>
      </div>
    </Dialog>
  );
}
