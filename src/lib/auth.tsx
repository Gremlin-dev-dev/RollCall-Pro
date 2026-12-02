import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";

import type { Role } from "@/components/rollcall/model";
import { PRIVACY_VERSION } from "@/lib/privacy";
import { supabase } from "@/lib/supabase";

export type AccountStatus = "pending" | "active" | "suspended" | "rejected";

export type Profile = {
  id: string;
  role: Role | null;
  status: AccountStatus;
  full_name: string;
  email: string | null;
  matric_number: string | null;
  department: string | null;
  programme: string | null;
  level: string | null;
  academic_session: string | null;
  semester: string | null;
  consent_version: string | null;
  photo_path: string | null;
};

export type CrApplication = {
  id: string;
  status: "pending" | "approved" | "rejected";
  rejection_reason: string | null;
  created_at: string;
};

export type Membership = {
  id: string;
  status: "pending" | "verified" | "rejected";
  class_group_id: string;
};

export type AccountData = {
  profile: Profile | null;
  application: CrApplication | null;
  membership: Membership | null;
};

export type StudentRegistration = { fullName: string; matricNumber: string; classCode: string; password: string };
export type CrRegistration = {
  fullName: string;
  email: string;
  officialId: string;
  department: string;
  programme: string;
  level: string;
  academicSession: string;
  semester: string;
  password: string;
};

type AuthContextValue = {
  phase: "loading" | "signed-out" | "ready";
  session: Session | null;
  account: AccountData | null;
  loadError: string | null;
  /** Each action resolves to an error message, or null on success. */
  signInStaff: (email: string, password: string) => Promise<string | null>;
  signInStudent: (matricNumber: string, password: string) => Promise<string | null>;
  registerStudent: (values: StudentRegistration) => Promise<string | null>;
  registerCr: (values: CrRegistration) => Promise<string | null>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  /** Records agreement to the current privacy notice; resolves to an error message or null. */
  recordConsent: () => Promise<string | null>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const PROFILE_COLUMNS =
  "id, role, status, full_name, email, matric_number, department, programme, level, academic_session, semester, consent_version, photo_path";
async function functionErrorMessage(error: unknown, fallback: string): Promise<string> {
  const context = (error as { context?: unknown } | null)?.context;
  if (context instanceof Response) {
    try {
      const body = (await context.clone().json()) as { error?: unknown };
      if (typeof body.error === "string") return body.error;
    } catch {
      // fall through to the fallback message
    }
  }
  return fallback;
}

async function loadAccount(userId: string): Promise<{ data: AccountData | null; error: string | null }> {
  const { data, error } = await supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).maybeSingle();
  if (error) return { data: null, error: "We could not load your account. Please try again." };
  const profile = (data as Profile | null) ?? null;
  if (!profile) return { data: { profile: null, application: null, membership: null }, error: null };

  let application: CrApplication | null = null;
  let membership: Membership | null = null;
  if (profile.role === null) {
    const result = await supabase
      .from("cr_applications")
      .select("id, status, rejection_reason, created_at")
      .eq("applicant_id", userId)
      .maybeSingle();
    application = (result.data as CrApplication | null) ?? null;
  } else if (profile.role === "student") {
    const result = await supabase
      .from("student_memberships")
      .select("id, status, class_group_id")
      .eq("student_id", userId)
      .maybeSingle();
    membership = (result.data as Membership | null) ?? null;
  }
  return { data: { profile, application, membership }, error: null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // undefined = still restoring the session from storage
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [account, setAccount] = useState<AccountData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session);
    });
    // Only store the session here; never call Supabase inside this callback.
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const sessionLoading = session === undefined;
  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (sessionLoading) return undefined;
    if (!userId) {
      setAccount(null);
      setLoadError(null);
      return undefined;
    }
    let active = true;
    setAccount(null);
    setLoadError(null);
    void loadAccount(userId).then((result) => {
      if (!active) return;
      setAccount(result.data);
      setLoadError(result.error);
    });
    return () => {
      active = false;
    };
  }, [sessionLoading, userId]);

  const signInStaff = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (!error) return null;
    return error.status === 429 ? "Too many attempts. Please wait a few minutes and try again." : "Invalid email or password.";
  }, []);

  const signInStudent = useCallback(async (matricNumber: string, password: string) => {
    const { data, error } = await supabase.functions.invoke("student-login", { body: { matricNumber, password } });
    if (error) return functionErrorMessage(error, "Could not reach the server. Please try again.");
    const tokens = (data as { session?: { access_token?: string; refresh_token?: string } } | null)?.session;
    if (!tokens?.access_token || !tokens.refresh_token) return "Invalid matric number or password.";
    const result = await supabase.auth.setSession({ access_token: tokens.access_token, refresh_token: tokens.refresh_token });
    return result.error ? "Could not start your session. Please try again." : null;
  }, []);

  const registerStudent = useCallback(
    async (values: StudentRegistration) => {
      const { error } = await supabase.functions.invoke("student-register", { body: values });
      if (error) return functionErrorMessage(error, "Registration failed. Please try again.");
      const signInError = await signInStudent(values.matricNumber, values.password);
      return signInError ? "Your account was created. Please sign in to continue." : null;
    },
    [signInStudent],
  );

  const registerCr = useCallback(
    async (values: CrRegistration) => {
      const { error } = await supabase.functions.invoke("cr-register", { body: values });
      if (error) return functionErrorMessage(error, "Registration failed. Please try again.");
      const signInError = await signInStaff(values.email, values.password);
      return signInError ? "Your application was submitted. Please sign in to see its status." : null;
    },
    [signInStaff],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setAccount(null);
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const result = await loadAccount(userId);
    setAccount(result.data);
    setLoadError(result.error);
  }, [userId]);

  const recordConsent = useCallback(async () => {
    const { error } = await supabase.rpc("accept_privacy_notice", { p_version: PRIVACY_VERSION });
    if (error) return "Could not save your agreement. Please try again.";
    const { data } = await supabase.auth.getSession();
    const id = data.session?.user.id;
    if (id) {
      const result = await loadAccount(id);
      setAccount(result.data);
      setLoadError(result.error);
    }
    return null;
  }, []);

  const phase: AuthContextValue["phase"] =
    session === undefined ? "loading" : session === null ? "signed-out" : account === null && !loadError ? "loading" : "ready";

  const value = useMemo<AuthContextValue>(
    () => ({
      phase,
      session: session ?? null,
      account,
      loadError,
      signInStaff,
      signInStudent,
      registerStudent,
      registerCr,
      signOut,
      refresh,
      recordConsent,
    }),
    [phase, session, account, loadError, signInStaff, signInStudent, registerStudent, registerCr, signOut, refresh, recordConsent],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
