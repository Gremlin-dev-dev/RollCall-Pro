import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

export type DeviceRow = {
  id: string;
  label: string | null;
  status: "active" | "pending" | "revoked" | "rejected";
  last_used_at: string | null;
  decided_at: string | null;
  created_at: string;
};

type SubmitOutcome = { ok: boolean; code?: string; message: string; status?: string };

/* ---------- small helpers ---------- */

function fromB64u(value: string): ArrayBuffer {
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes.buffer;
}

function toB64u(buffer: ArrayBuffer): string {
  let text = "";
  for (const byte of new Uint8Array(buffer)) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function readError(error: unknown, fallback: string): Promise<string> {
  const context = (error as { context?: unknown } | null)?.context;
  if (context instanceof Response) {
    try {
      const body = (await context.clone().json()) as { error?: unknown };
      if (typeof body.error === "string") return body.error;
    } catch {
      // use the fallback
    }
  }
  return fallback;
}

async function callPasskey<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("passkey", { body });
  if (error) throw new Error(await readError(error, "Could not reach the server. Please try again."));
  return data as T;
}

/** A short, friendly name for this device, such as "Android phone (Chrome)". */
export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const kind = /iphone/i.test(ua)
    ? "iPhone"
    : /ipad/i.test(ua)
      ? "iPad"
      : /android/i.test(ua)
        ? "Android phone"
        : /windows/i.test(ua)
          ? "Windows computer"
          : /macintosh/i.test(ua)
            ? "Mac"
            : /linux/i.test(ua)
              ? "Linux computer"
              : "Device";
  const browser = /edg\//i.test(ua) ? "Edge" : /firefox/i.test(ua) ? "Firefox" : /chrome|crios/i.test(ua) ? "Chrome" : /safari/i.test(ua) ? "Safari" : "browser";
  return `${kind} (${browser})`;
}

/** True when this phone or computer can create a passkey (it needs a screen lock). */
export async function passkeySupport(): Promise<boolean> {
  if (typeof window === "undefined" || !window.PublicKeyCredential) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/* ---------- registering a device ---------- */

type CreationJson = {
  challenge: string;
  rp: PublicKeyCredentialRpEntity;
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: PublicKeyCredentialParameters[];
  timeout?: number;
  excludeCredentials?: { id: string; type: "public-key"; transports?: AuthenticatorTransport[] }[];
  authenticatorSelection?: AuthenticatorSelectionCriteria;
  attestation?: AttestationConveyancePreference;
};

function toCreationOptions(json: CreationJson): PublicKeyCredentialCreationOptions {
  return {
    challenge: fromB64u(json.challenge),
    rp: json.rp,
    user: { id: fromB64u(json.user.id), name: json.user.name, displayName: json.user.displayName },
    pubKeyCredParams: json.pubKeyCredParams,
    ...(json.timeout !== undefined ? { timeout: json.timeout } : {}),
    ...(json.authenticatorSelection ? { authenticatorSelection: json.authenticatorSelection } : {}),
    ...(json.attestation ? { attestation: json.attestation } : {}),
    excludeCredentials: (json.excludeCredentials ?? []).map((entry) => ({
      id: fromB64u(entry.id),
      type: "public-key" as const,
      ...(entry.transports ? { transports: entry.transports } : {}),
    })),
  };
}

/**
 * Creates a passkey on this device and registers it.
 * Resolves to "active" (first device) or "pending" (a change request that the class representative must approve).
 */
export async function registerPasskey(): Promise<"active" | "pending"> {
  const { options } = await callPasskey<{ options: CreationJson }>({ action: "register-options" });

  let credential: PublicKeyCredential | null = null;
  try {
    credential = (await navigator.credentials.create({ publicKey: toCreationOptions(options) })) as PublicKeyCredential | null;
  } catch (error) {
    if (error instanceof DOMException && error.name === "InvalidStateError") throw new Error("This device is already registered.");
    throw new Error("The device check was cancelled or is not available on this phone. Make sure a screen lock (fingerprint, face, PIN or pattern) is set, then try again.");
  }
  if (!credential) throw new Error("The device check did not complete. Please try again.");

  const attestation = credential.response as AuthenticatorAttestationResponse;
  const payload = {
    id: credential.id,
    rawId: toB64u(credential.rawId),
    type: "public-key",
    clientExtensionResults: credential.getClientExtensionResults(),
    ...(credential.authenticatorAttachment ? { authenticatorAttachment: credential.authenticatorAttachment } : {}),
    response: {
      clientDataJSON: toB64u(attestation.clientDataJSON),
      attestationObject: toB64u(attestation.attestationObject),
      transports: attestation.getTransports?.() ?? [],
    },
  };
  const result = await callPasskey<{ status: "active" | "pending" }>({ action: "register-verify", credential: payload, label: deviceLabel() });
  return result.status;
}

/* ---------- using the device to mark attendance ---------- */

type RequestJson = {
  challenge: string;
  rpId?: string;
  timeout?: number;
  userVerification?: UserVerificationRequirement;
  allowCredentials?: { id: string; type: "public-key"; transports?: AuthenticatorTransport[] }[];
};

/** Asks the phone to prove it is the registered device (fingerprint, face, PIN or pattern). */
export async function getPasskeyAssertion(): Promise<unknown> {
  const { options } = await callPasskey<{ options: RequestJson }>({ action: "auth-options" });

  let credential: PublicKeyCredential | null = null;
  try {
    credential = (await navigator.credentials.get({
      publicKey: {
        challenge: fromB64u(options.challenge),
        ...(options.rpId ? { rpId: options.rpId } : {}),
        ...(options.timeout !== undefined ? { timeout: options.timeout } : {}),
        ...(options.userVerification ? { userVerification: options.userVerification } : {}),
        allowCredentials: (options.allowCredentials ?? []).map((entry) => ({
          id: fromB64u(entry.id),
          type: "public-key" as const,
          ...(entry.transports ? { transports: entry.transports } : {}),
        })),
      },
    })) as PublicKeyCredential | null;
  } catch {
    throw new Error("We could not verify this device. If you are using a new phone, open Profile and request a device change.");
  }
  if (!credential) throw new Error("The device check did not complete. Please try again.");

  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: credential.id,
    rawId: toB64u(credential.rawId),
    type: "public-key",
    clientExtensionResults: credential.getClientExtensionResults(),
    ...(credential.authenticatorAttachment ? { authenticatorAttachment: credential.authenticatorAttachment } : {}),
    response: {
      clientDataJSON: toB64u(response.clientDataJSON),
      authenticatorData: toB64u(response.authenticatorData),
      signature: toB64u(response.signature),
      ...(response.userHandle ? { userHandle: toB64u(response.userHandle) } : {}),
    },
  };
}

export async function submitAttendance(input: {
  assertion: unknown;
  sessionId: string;
  pin: string;
  qrToken: string;
  lat: number;
  lng: number;
  accuracy: number;
  positionTime: number;
}): Promise<SubmitOutcome> {
  return callPasskey<SubmitOutcome>({ action: "submit", ...input });
}

/* ---------- reading the student's devices ---------- */

export function useStudentDevices(enabled: boolean) {
  return useQuery({
    queryKey: ["student", "devices"],
    enabled,
    queryFn: async (): Promise<DeviceRow[]> => {
      const { data, error } = await supabase
        .from("student_devices")
        .select("id, label, status, last_used_at, decided_at, created_at")
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as DeviceRow[];
    },
  });
}
