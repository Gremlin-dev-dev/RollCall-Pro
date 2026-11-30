import { useState } from "react";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/rollcall/records-ui";
import { promptInstall, useInstallMode } from "@/lib/pwa";

/** Shows only when the app is not installed yet and the device can install it. */
export function InstallAppButton() {
  const mode = useInstallMode();
  const [help, setHelp] = useState(false);

  if (mode === "hidden") return null;

  async function install() {
    if (mode === "prompt") await promptInstall();
    else setHelp(true);
  }

  return (
    <>
      <Button type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" aria-label="Install app" onClick={() => void install()}>
        <Download aria-hidden="true" /> <span className="rc-install-text">Install app</span>
      </Button>
      {help && (
        <Dialog title="Install RollCall Pro" eyebrow="ADD TO HOME SCREEN" onClose={() => setHelp(false)}>
          <ol className="rc-steps">
            <li>Open this page in <strong>Safari</strong>. Other iPhone browsers cannot install apps.</li>
            <li>Tap the <strong>Share</strong> button.</li>
            <li>Choose <strong>Add to Home Screen</strong>.</li>
            <li>Tap <strong>Add</strong>. RollCall Pro now opens like a normal app.</li>
          </ol>
          <div className="rc-dialog-actions">
            <Button type="button" className="rc-button rc-button-primary" onClick={() => setHelp(false)}>
              Got it
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
