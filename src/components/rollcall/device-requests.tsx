import { useState } from "react";

import { Button } from "@/components/ui/button";
import { PhotoAvatar } from "@/components/rollcall/photo-avatar";
import { useDecideDevice, useDeviceRequests } from "@/lib/cr-actions";
import { useConfirm } from "@/lib/confirm";
import { formatDateTime } from "@/lib/format";
import { usePhotoUrls } from "@/lib/photo";

/** Shown at the top of the Students screen when students are asking to use a new phone. */
export function DeviceRequests() {
  const requests = useDeviceRequests();
  const photos = usePhotoUrls((requests.data ?? []).map((request) => request.photo_path));
  const decide = useDecideDevice();
  const confirmAction = useConfirm();
  const [message, setMessage] = useState("");

  const rows = requests.data ?? [];
  if (rows.length === 0 && !message) return null;

  async function act(id: string, name: string, approve: boolean) {
    const accepted = await confirmAction({
      title: approve ? `Approve ${name}'s new device?` : `Reject ${name}'s request?`,
      message: approve
        ? "Their old phone will stop working for attendance straight away. Only approve if you are sure it is really them."
        : "They will keep using their current device.",
      confirmLabel: approve ? "Approve device" : "Reject",
    });
    if (!accepted) return;
    setMessage("");
    decide.mutate({ id, approve }, { onError: (error) => setMessage(error.message) });
  }

  return (
    <section className="rc-section-block rc-device-requests">
      <div className="rc-section-title">
        <div>
          <p className="rc-eyebrow">DEVICE CHANGE REQUESTS</p>
          <h2>{rows.length === 1 ? "1 student needs approval" : `${rows.length} students need approval`}</h2>
        </div>
      </div>
      {message && (
        <p className="rc-form-notice" role="alert">
          {message}
        </p>
      )}
      <ul className="rc-activity-rows">
        {rows.map((request) => {
          const url = request.photo_path ? (photos.data?.[request.photo_path] ?? null) : null;
          return (
            <li key={request.id}>
              <div className="rc-identity-person">
                <PhotoAvatar url={url} name={request.student_name} size="sm" />
                <div>
                  <strong>{request.student_name}</strong>
                  <span className="rc-muted-copy">
                    {request.matric_number ? `${request.matric_number} · ` : ""}
                    {request.label ?? "New device"} · {formatDateTime(request.created_at)}
                  </span>
                </div>
              </div>
              <span className="rc-row-actions">
                <Button type="button" className="rc-button rc-button-primary rc-row-button" disabled={decide.isPending} onClick={() => void act(request.id, request.student_name, true)}>
                  Approve
                </Button>
                <Button type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" disabled={decide.isPending} onClick={() => void act(request.id, request.student_name, false)}>
                  Reject
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
