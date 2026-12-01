import { useState } from "react";
import { LogOut, Menu, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { BottomNav } from "@/components/rollcall/bottom-nav";
import { Brand } from "@/components/rollcall/brand";
import { InstallAppButton } from "@/components/rollcall/install-app-button";
import { NAVIGATION, ROLE_LABELS, type Role, type Section } from "@/components/rollcall/model";
import { PRIMARY_NAV } from "@/components/rollcall/nav-config";
import { ScreenView } from "@/components/rollcall/screen-view";
import { useNavBadges } from "@/lib/nav-badges";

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
  const badges = useNavBadges(role);
  const more = items.filter((item) => !PRIMARY_NAV[role].includes(item.id));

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
                {(badges[item.id] ?? 0) > 0 && <span className="rc-nav-badge">{badges[item.id]}</span>}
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

        <button type="button" tabIndex={-1} aria-label="Close menu" className={`rc-menu-scrim${menuOpen ? " is-open" : ""}`} onClick={() => setMenuOpen(false)} />

        <div className={`rc-mobile-menu${menuOpen ? " is-open" : ""}`} aria-hidden={!menuOpen}>
          <div className="rc-mobile-menu-role">
            <span className="rc-eyebrow">{ROLE_LABELS[role].toUpperCase()}</span>
            <span className="rc-topbar-current">{userName}</span>
          </div>
          <nav className="rc-mobile-menu-items" aria-label="More navigation">
            {more.map((item) => {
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
                  {(badges[item.id] ?? 0) > 0 && <span className="rc-nav-badge">{badges[item.id]}</span>}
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

      <BottomNav role={role} section={section} items={items} badges={badges} moreOpen={menuOpen} onNavigate={navigateTo} onToggleMore={() => setMenuOpen((open) => !open)} />
    </div>
  );
}
