import { useEffect, useState, type ChangeEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Brand } from "@/components/rollcall/brand";
import { PhotoAvatar } from "@/components/rollcall/photo-avatar";
import { Dialog } from "@/components/rollcall/records-ui";
import { useAuth, type Profile } from "@/lib/auth";
import { shrinkToJpeg, uploadMyPhoto, usePhotoUrl } from "@/lib/photo";

/** Pick or take a photo, preview it, and save it. */
export function PhotoUploader({ userId, name, onSaved }: { userId: string; name: string; onSaved: () => void }) {
  const queryClient = useQueryClient();
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setMessage("");
    setSaved(false);
    try {
      const shrunk = await shrinkToJpeg(file);
      setPhoto(shrunk);
      setPreview(URL.createObjectURL(shrunk));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "That image could not be used.");
    }
  }

  async function save() {
    if (!photo) return;
    setBusy(true);
    setMessage("");
    const error = await uploadMyPhoto(userId, photo);
    setBusy(false);
    if (error) {
      setMessage(error);
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["photos"] });
    setSaved(true);
    setPhoto(null);
    onSaved();
  }

  return (
    <div>
      <p className="rc-muted-copy">Use a clear, front-facing photo of your face in good light, without sunglasses or a hat, so your class representative can recognise you.</p>
      <div className="rc-photo-row">
        <PhotoAvatar url={preview} name={name} size="lg" />
        <div className="rc-photo-pick">
          <label className="rc-button rc-button-outline rc-file-button">
            Take a photo
            <input type="file" accept="image/*" capture="user" hidden onChange={(event) => void choose(event)} />
          </label>
          <label className="rc-button rc-button-outline rc-file-button">
            Choose from gallery
            <input type="file" accept="image/*" hidden onChange={(event) => void choose(event)} />
          </label>
        </div>
      </div>
      {message && (
        <p className="rc-form-notice" role="alert">
          {message}
        </p>
      )}
      {saved && <p className="rc-muted-copy">Photo saved.</p>}
      <div className="rc-code-actions">
        <Button type="button" className="rc-button rc-button-primary" disabled={!photo || busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save photo"}
        </Button>
      </div>
    </div>
  );
}

/** Full-page step: shown to a student who has no photo yet, or whose registration was rejected. */
export function PhotoSetupView({
  profile,
  eyebrow,
  title,
  body,
  onSaved,
  onSignOut,
}: {
  profile: Profile;
  eyebrow: string;
  title: string;
  body: string;
  onSaved: () => void;
  onSignOut: () => void;
}) {
  return (
    <main className="rc-auth-page">
      <div className="rc-auth-wrap">
        <header className="rc-auth-brand-row">
          <Brand />
        </header>
        <section className="rc-auth-card" aria-labelledby="photo-heading">
          <div className="rc-auth-content">
            <div className="rc-auth-intro">
              <p className="rc-eyebrow">{eyebrow}</p>
              <h1 id="photo-heading">{title}</h1>
              <p className="rc-muted-copy">{body}</p>
            </div>
            <PhotoUploader userId={profile.id} name={profile.full_name} onSaved={onSaved} />
            <div className="rc-code-actions">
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

/** Student profile page: shows the photo, and lets them change it until their CR verifies them. */
export function PhotoSection() {
  const auth = useAuth();
  const profile = auth.account?.profile ?? null;
  const membership = auth.account?.membership ?? null;
  const url = usePhotoUrl(profile?.photo_path);
  const [open, setOpen] = useState(false);

  if (!profile) return null;
  const locked = membership?.status === "verified" && Boolean(profile.photo_path);

  return (
    <section className="rc-section-block rc-profile-panel">
      <div className="rc-section-title">
        <div>
          <p className="rc-eyebrow">PROFILE PHOTO</p>
          <h2>Your photo</h2>
        </div>
      </div>
      <div className="rc-photo-row">
        <PhotoAvatar url={url} name={profile.full_name} size="lg" />
        <div>
          <p className="rc-muted-copy">
            {locked ? "Confirmed by your class representative." : "Your class representative uses this photo to recognise you before verifying your account."}
          </p>
          {!locked && (
            <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={() => setOpen(true)}>
              {profile.photo_path ? "Change photo" : "Add photo"}
            </Button>
          )}
        </div>
      </div>
      {open && (
        <Dialog title="Profile photo" eyebrow="PROFILE PHOTO" onClose={() => setOpen(false)}>
          <PhotoUploader
            userId={profile.id}
            name={profile.full_name}
            onSaved={() => {
              setOpen(false);
              void auth.refresh();
            }}
          />
        </Dialog>
      )}
    </section>
  );
}
