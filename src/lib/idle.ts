const NOTICE_KEY = "rollcall.signout-notice";

/** Leaves a message for the sign-in screen after an automatic sign-out. */
export function rememberIdleSignOut(): void {
  try {
    sessionStorage.setItem(NOTICE_KEY, "You were signed out because of inactivity. Please sign in again.");
  } catch {
    // nothing to remember
  }
}

/** Returns (and forgets) the message left by an automatic sign-out, or an empty string. */
export function takeSignOutNotice(): string {
  try {
    const message = sessionStorage.getItem(NOTICE_KEY) ?? "";
    sessionStorage.removeItem(NOTICE_KEY);
    return message;
  } catch {
    return "";
  }
}
