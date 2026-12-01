import type { LucideIcon } from "lucide-react";
import { Menu } from "lucide-react";

import type { Role } from "@/components/rollcall/model";
import { PRIMARY_NAV, SHORT_LABELS } from "@/components/rollcall/nav-config";

type NavItem = { id: string; label: string; icon: LucideIcon };

type Props = {
  role: Role;
  section: string;
  items: NavItem[];
  badges: Record<string, number>;
  moreOpen: boolean;
  onNavigate: (id: string) => void;
  onToggleMore: () => void;
};

function Badge({ count }: { count: number }) {
  return count > 0 ? <span className="rc-bottom-badge">{count > 99 ? "99+" : count}</span> : null;
}

/** Phone-only bar fixed to the bottom of the screen. */
export function BottomNav({ role, section, items, badges, moreOpen, onNavigate, onToggleMore }: Props) {
  const primaryIds = PRIMARY_NAV[role];
  const primary = primaryIds.flatMap((id) => items.filter((item) => item.id === id));
  const rest = items.filter((item) => !primaryIds.includes(item.id));
  const moreCount = rest.reduce((sum, item) => sum + (badges[item.id] ?? 0), 0);
  const inMore = rest.some((item) => item.id === section);

  return (
    <nav className="rc-bottom-nav" aria-label="Main navigation">
      {primary.map((item) => {
        const Icon = item.icon;
        const active = section === item.id && !moreOpen;
        return (
          <button
            key={item.id}
            type="button"
            className={`rc-bottom-item${active ? " is-active" : ""}${item.id === "mark-attendance" ? " is-hero" : ""}`}
            aria-current={section === item.id ? "page" : undefined}
            onClick={() => onNavigate(item.id)}
          >
            <span className="rc-bottom-icon">
              <Icon aria-hidden="true" />
              <Badge count={badges[item.id] ?? 0} />
            </span>
            <span className="rc-bottom-label">{SHORT_LABELS[item.id] ?? item.label}</span>
          </button>
        );
      })}
      <button
        type="button"
        className={`rc-bottom-item${moreOpen || inMore ? " is-active" : ""}`}
        aria-expanded={moreOpen}
        onClick={onToggleMore}
      >
        <span className="rc-bottom-icon">
          <Menu aria-hidden="true" />
          <Badge count={moreCount} />
        </span>
        <span className="rc-bottom-label">More</span>
      </button>
    </nav>
  );
}
