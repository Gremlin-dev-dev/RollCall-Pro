import { useSyncExternalStore } from "react";

// Tiny shared flag: while true, the app shows the "forgot password" screens
// instead of the workspace, even though the code check signs the person in.
let recovering = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function startRecovery() {
  recovering = true;
  emit();
}

export function stopRecovery() {
  recovering = false;
  emit();
}

export function useRecovering(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
    () => recovering,
    () => false,
  );
}
