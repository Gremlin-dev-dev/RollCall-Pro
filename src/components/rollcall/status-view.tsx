import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Brand } from "@/components/rollcall/brand";

type Props = {
  eyebrow: string;
  title: string;
  body: string;
  detail?: ReactNode;
  onRefresh?: () => void;
  onSignOut?: () => void;
};

/** Full-page message in the same card style as the sign-in screen. */
export function StatusView({ eyebrow, title, body, detail, onRefresh, onSignOut }: Props) {
  return (
    <main className="rc-auth-page">
      <div className="rc-auth-wrap">
        <header className="rc-auth-brand-row">
          <Brand />
        </header>
        <section className="rc-auth-card" aria-labelledby="status-heading">
          <div className="rc-auth-content">
            <div className="rc-auth-intro">
              <p className="rc-eyebrow">{eyebrow}</p>
              <h1 id="status-heading">{title}</h1>
              <p className="rc-muted-copy">{body}</p>
            </div>
            {detail}
            {(onRefresh || onSignOut) && (
              <div className="rc-code-actions">
                {onRefresh && (
                  <Button type="button" className="rc-button rc-button-primary" onClick={onRefresh}>
                    Check again
                  </Button>
                )}
                {onSignOut && (
                  <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={onSignOut}>
                    Sign out
                  </Button>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
