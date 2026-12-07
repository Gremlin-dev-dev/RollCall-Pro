import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { AuthView } from "@/components/rollcall/auth-view";
import { ConfirmProvider } from "@/components/rollcall/confirm-provider";
import { ForgotPasswordView } from "@/components/rollcall/forgot-password-view";
import { IdleGuard } from "@/components/rollcall/idle-guard";
import { DeviceSetupView } from "@/components/rollcall/device-tools";
import { PhotoSetupView } from "@/components/rollcall/photo-tools";
import { PrivacyConsentView } from "@/components/rollcall/privacy-notice";
import { ReapplyView } from "@/components/rollcall/reapply-view";
import { StatusView } from "@/components/rollcall/status-view";
import { WorkspaceShell } from "@/components/rollcall/workspace-shell";
import type { Role, Section } from "@/components/rollcall/model";
import { AuthProvider, useAuth } from "@/lib/auth";
import { useConfirm } from "@/lib/confirm";
import { captureCheckinLink, peekCheckinLink } from "@/lib/deeplink";
import { rememberIdleSignOut } from "@/lib/idle";
import { useStudentDevices } from "@/lib/passkey";
import { PRIVACY_VERSION } from "@/lib/privacy";
import { registerServiceWorker } from "@/lib/pwa";
import { useRecovering } from "@/lib/recovery";
import { isSupabaseConfigured } from "@/lib/supabase";

export function RollCallApp() {
  useEffect(() => {
    registerServiceWorker();
  }, []);

  return (
    <AuthProvider>
      <ConfirmProvider>
        <AppContent />
      </ConfirmProvider>
    </AuthProvider>
  );
}

function AppContent() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const confirmAction = useConfirm();
  const recovering = useRecovering();
  const [authRole, setAuthRole] = useState<Role>("student");
  const [section, setSection] = useState<Section>(() => {
    captureCheckinLink();
    return peekCheckinLink() ? "mark-attendance" : "overview";
  });
  const [deviceSkipped, setDeviceSkipped] = useState(false);
  const devices = useStudentDevices(auth.phase === "ready" && auth.account?.profile?.role === "student");

  async function signOut() {
    const accepted = await confirmAction({
      title: "Sign out?",
      message: "You will need to sign in again to continue.",
      confirmLabel: "Sign out",
    });
    if (!accepted) return;
    await auth.signOut();
    queryClient.clear();
    setSection("overview");
  }

    async function idleSignOut() {
    rememberIdleSignOut();
    await auth.signOut();
    queryClient.clear();
    setSection("overview");
  }

  if (!isSupabaseConfigured) {
    return (
      <StatusView
        eyebrow="CONFIGURATION"
        title="Backend not configured."
        body="Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment, then restart the app."
      />
    );
  }

  if (recovering) {
    return <ForgotPasswordView />;
  }

  if (auth.phase === "loading") {
    return <StatusView eyebrow="ROLLCALL PRO" title="Loading…" body="Restoring your session." />;
  }

  if (auth.phase === "signed-out") {
    return <AuthView role={authRole} onRoleChange={setAuthRole} />;
  }

  if (auth.loadError) {
    return (
      <StatusView eyebrow="ACCOUNT" title="Something went wrong." body={auth.loadError} onRefresh={() => void auth.refresh()} onSignOut={() => void signOut()} />
    );
  }

  const profile = auth.account?.profile ?? null;
  if (!profile) {
    return (
      <StatusView
        eyebrow="ACCOUNT"
        title="Account setup incomplete."
        body="Your sign-in worked, but no RollCall Pro profile is linked to it. Contact the platform administrator."
        onSignOut={() => void signOut()}
      />
    );
  }

  if (profile.consent_version !== PRIVACY_VERSION) {
    return <PrivacyConsentView onAccept={auth.recordConsent} onSignOut={() => void signOut()} />;
  }

  if (profile.role === "student" && profile.status === "active" && devices.isSuccess && devices.data.length === 0 && !deviceSkipped) {
    return <DeviceSetupView onDone={() => void devices.refetch()} onSkip={() => setDeviceSkipped(true)} onSignOut={() => void signOut()} />;
  }

  if (profile.role === null) {
    const application = auth.account?.application ?? null;
    if (profile.status === "rejected" || application?.status === "rejected") {
      return <ReapplyView profile={profile} reason={application?.rejection_reason ?? null} onDone={() => void auth.refresh()} onSignOut={() => void signOut()} />;
    }
    return (
      <StatusView
        eyebrow="APPLICATION"
        title="Application pending."
        body="Your class representative application is awaiting review by the platform administrator. You will get access as soon as it is approved."
        onRefresh={() => void auth.refresh()}
        onSignOut={() => void signOut()}
      />
    );
  }

    if (profile.role === "student" && profile.status === "active" && !profile.photo_path) {
    return (
      <PhotoSetupView
        profile={profile}
        eyebrow="WELCOME"
        title="Add your profile photo."
        body="Your class representative needs to recognise you before they can verify your account."
        onSaved={() => void auth.refresh()}
        onSignOut={() => void signOut()}
      />
    );
  }

  if (profile.status === "suspended") {
    return (
      <StatusView
        eyebrow="ACCOUNT"
        title="Account suspended."
        body="This account has been suspended. Contact the platform administrator for help."
        onSignOut={() => void signOut()}
      />
    );
  }

  if (profile.role === "student") {
    const membership = auth.account?.membership ?? null;
    if (membership?.status === "rejected") {
      return (
        <StatusView
          eyebrow="REGISTRATION"
          title="Registration not verified."
          body="Your class representative did not verify your registration. Contact them if you think this is a mistake."
          onSignOut={() => void signOut()}
        />
      );
    }
    if (!membership || membership.status === "pending") {
            return (
        <PhotoSetupView
          profile={profile}
          eyebrow="REGISTRATION"
          title="Registration not verified."
          body="Your class representative did not verify your registration. If your photo was unclear, upload a better one so they can review you again."
          onSaved={() => void auth.refresh()}
          onSignOut={() => void signOut()}
        />
      );
    }
  }

    return (
    <>
      <WorkspaceShell
        role={profile.role}
        section={profile.role !== "student" && section === "mark-attendance" ? "overview" : section}
        onSectionChange={setSection}
        userName={profile.full_name}
        onSignOut={() => void signOut()}
      />
      <IdleGuard role={profile.role} onTimeout={() => void idleSignOut()} />
    </>
  );
}
