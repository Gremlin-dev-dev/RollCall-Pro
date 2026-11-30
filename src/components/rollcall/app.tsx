import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { AuthView } from "@/components/rollcall/auth-view";
import { ConfirmProvider } from "@/components/rollcall/confirm-provider";
import { StatusView } from "@/components/rollcall/status-view";
import { WorkspaceShell } from "@/components/rollcall/workspace-shell";
import type { Role, Section } from "@/components/rollcall/model";
import { AuthProvider, useAuth } from "@/lib/auth";
import { useConfirm } from "@/lib/confirm";
import { isSupabaseConfigured } from "@/lib/supabase";

export function RollCallApp() {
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
  const [authRole, setAuthRole] = useState<Role>("student");
  const [section, setSection] = useState<Section>("overview");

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

  if (!isSupabaseConfigured) {
    return (
      <StatusView
        eyebrow="CONFIGURATION"
        title="Backend not configured."
        body="Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment, then restart the app."
      />
    );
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

  if (profile.role === null) {
    const application = auth.account?.application ?? null;
    if (profile.status === "rejected" || application?.status === "rejected") {
      return (
        <StatusView
          eyebrow="APPLICATION"
          title="Application not approved."
          body="The administrator did not approve your class representative application."
          detail={application?.rejection_reason ? <p className="rc-form-notice">Reason: {application.rejection_reason}</p> : null}
          onSignOut={() => void signOut()}
        />
      );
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
        <StatusView
          eyebrow="REGISTRATION"
          title="Awaiting verification."
          body="Your class representative needs to verify your registration before you can use the student workspace."
          onRefresh={() => void auth.refresh()}
          onSignOut={() => void signOut()}
        />
      );
    }
  }

  return (
    <WorkspaceShell
      role={profile.role}
      section={section}
      onSectionChange={setSection}
      userName={profile.full_name}
      onSignOut={() => void signOut()}
    />
  );
}
