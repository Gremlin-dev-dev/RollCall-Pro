import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/rollcall/records-ui";
import { ConfirmContext, type ConfirmFn, type ConfirmOptions } from "@/lib/confirm";

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>(
    (next) =>
      new Promise<boolean>((resolve) => {
        resolver.current?.(false); // a newer question cancels an older unanswered one
        resolver.current = resolve;
        setOptions(next);
      }),
    [],
  );

  const close = useCallback((result: boolean) => {
    resolver.current?.(result);
    resolver.current = null;
    setOptions(null);
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {options && <ConfirmDialog options={options} onClose={close} />}
    </ConfirmContext.Provider>
  );
}

function ConfirmDialog({ options, onClose }: { options: ConfirmOptions; onClose: (result: boolean) => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus(); // the safe choice is focused first
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <Dialog title={options.title} eyebrow={options.eyebrow ?? "PLEASE CONFIRM"} onClose={() => onClose(false)}>
      <p className="rc-muted-copy">{options.message}</p>
      <div className="rc-dialog-actions">
        <Button ref={cancelRef} type="button" variant="outline" className="rc-button rc-button-outline" onClick={() => onClose(false)}>
          {options.cancelLabel ?? "Cancel"}
        </Button>
        <Button type="button" className="rc-button rc-button-primary" onClick={() => onClose(true)}>
          {options.confirmLabel ?? "Confirm"}
        </Button>
      </div>
    </Dialog>
  );
}
