import { BellRing } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/rollcall/empty-state";
import { formatDateTime } from "@/lib/format";
import { useMarkRead, useNotifications } from "@/lib/notifications";

export function NotificationsPanel() {
  const { data, isLoading, error } = useNotifications();
  const markRead = useMarkRead();
  const unread = (data ?? []).filter((item) => !item.read_at).length;

  return (
    <section className="rc-section-block rc-records-block">
      <div className="rc-section-title rc-panel-title">
        <div>
          <p className="rc-eyebrow">INBOX</p>
          <h2>{unread > 0 ? `${unread} unread` : "All caught up"}</h2>
        </div>
        <Button
          type="button"
          variant="outline"
          className="rc-button rc-button-outline rc-row-button"
          disabled={unread === 0 || markRead.isPending}
          onClick={() => markRead.mutate("all")}
        >
          Mark all as read
        </Button>
      </div>
      {error ? (
        <p className="rc-form-notice" role="alert">
          Notifications could not be loaded. {error.message}
        </p>
      ) : isLoading ? (
        <p className="rc-muted-copy rc-panel-pad">Loading notifications…</p>
      ) : (data ?? []).length === 0 ? (
        <EmptyState icon={BellRing} title="No notifications yet" description="Updates about applications, classes and attendance will appear here." />
      ) : (
        <ul className="rc-notification-list">
          {(data ?? []).map((item) => (
            <li key={item.id} className={`rc-notification-item${item.read_at ? "" : " is-unread"}`}>
              <span className="rc-unread-dot" aria-hidden="true" />
              <div className="rc-notification-body">
                <strong>{item.title}</strong>
                {item.body && <p>{item.body}</p>}
                <span className="rc-muted-copy">{formatDateTime(item.created_at)}</span>
              </div>
              {!item.read_at && (
                <Button type="button" variant="ghost" className="rc-row-button" disabled={markRead.isPending} onClick={() => markRead.mutate(item.id)}>
                  Mark read
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
