export function isValidLateExtension(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes >= 0 && minutes <= 60;
}

/** Matric numbers are compared case-insensitively with all whitespace removed. */
export function normalizeMatric(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

export function isValidMatric(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9/._\- ]{2,39}$/.test(value.trim());
}

export function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

/** Returns a message when the password is unacceptable, otherwise null. */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return "Password must be at least 8 characters.";
  if (password.length > 72) return "Password must be 72 characters or fewer.";
  return null;
}
