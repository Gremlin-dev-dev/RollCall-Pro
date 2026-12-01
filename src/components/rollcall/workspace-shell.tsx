import { useState } from "react";
import { LogOut, Menu, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Brand } from "@/components/rollcall/brand";
import { NAVIGATION, ROLE_LABELS, type Role, type Section } from "@/components/rollcall/model";
import { ScreenView } from "@/components/rollcall/screen-view";
import { InstallAppButton } from "@/components/rollcall/install-app-button";
import { useUnreadCount } from "@/lib/notifications";

type Props = {
  role: Role;
  section: Section;
  onSectionChange: (section: Section) => void;
  userName: string;
  onSignOut: () => void;
};

export function WorkspaceShell({ role, section, onSectionChange, userName, onSignOut }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const items = NAVIGATION[role];
  const unread = useUnreadCount().data ?? 0;

  function navigateTo(nextSection: Section) {
    onSectionChange(nextSection);
    setMenuOpen(false);
  }

  return (
    <div className="rc-workspace">
      <aside className="rc-sidebar">
        <div className="rc-sidebar-brand"><Brand compact /></div>
        <div className="rc-sidebar-role">
          <span className="rc-eyebrow">{ROLE_LABELS[role].toUpperCase()}</span>
          <span className="rc-topbar-current">{userName}</span>
        </div>
        <nav className="rc-side-nav" aria-label={`${ROLE_LABELS[role]} navigation`}>
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <Button
                key={item.id}
                type="button"
                variant="ghost"
                className={`rc-nav-item${section === item.id ? " is-active" : ""}`}
                aria-current={section === item.id ? "page" : undefined}
                onClick={() => navigateTo(item.id)}
              >
                <Icon aria-hidden="true" /> <span>{item.label}</span>
                {item.id.includes("notifications") && unread > 0 && <span className="rc-nav-badge">{unread}</span>}
              </Button>
            );
          })}
        </nav>
        <Button type="button" variant="ghost" className="rc-back-button" onClick={onSignOut}>
          <LogOut aria-hidden="true" /> Sign out
        </Button>
      </aside>

      <div className="rc-workspace-main">
        <header className="rc-topbar">
          <Button type="button" variant="ghost" className="rc-mobile-menu-button" aria-label={menuOpen ? "Close navigation" : "Open navigation"} onClick={() => setMenuOpen((open) => !open)}>
            {menuOpen ? <X className="rc-icon-swap" aria-hidden="true" /> : <Menu className="rc-icon-swap" aria-hidden="true" />}
          </Button>
          <div className="rc-topbar-title">
            <span className="rc-eyebrow">{ROLE_LABELS[role]}</span>
            <span className="rc-topbar-current">{items.find((item) => item.id === section)?.label ?? "Overview"}</span>
          </div>
          <span className="rc-preview-badge"><span /> {userName}</span>
          <InstallAppButton />
          <Button type="button" variant="ghost" className="rc-topbar-exit" onClick={onSignOut}>Sign out <LogOut aria-hidden="true" /></Button>
        </header>

        <div className={`rc-mobile-menu${menuOpen ? " is-open" : ""}`} aria-hidden={!menuOpen}>
          <div className="rc-mobile-menu-role">
            <span className="rc-eyebrow">{ROLE_LABELS[role].toUpperCase()}</span>
            <span className="rc-topbar-current">{userName}</span>
          </div>
          <nav className="rc-mobile-menu-items" aria-label="Workspace navigation">
            {items.map((item) => {
              const Icon = item.icon;
              return (
                <Button
                  key={item.id}
                  type="button"
                  variant="ghost"
                  className={`rc-nav-item${section === item.id ? " is-active" : ""}`}
                  onClick={() => navigateTo(item.id)}
                >
                  <Icon aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.id.includes("notifications") && unread > 0 && <span className="rc-nav-badge">{unread}</span>}
                </Button>
              );
            })}
          </nav>
          <Button type="button" variant="ghost" className="rc-back-button" onClick={onSignOut}>
            <LogOut aria-hidden="true" /> Sign out
          </Button>
        </div>

        <main className="rc-workspace-content">
          <ScreenView role={role} section={section} onNavigate={navigateTo} />
        </main>
        <footer className="rc-workspace-footer"><span>ROLLCALL PRO</span><span>Signed in as {userName}</span></footer>
      </div>
    </div>
  );
}
