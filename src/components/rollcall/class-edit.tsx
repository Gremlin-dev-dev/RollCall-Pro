import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, FormField } from "@/components/rollcall/records-ui";
import { useUpdateClass } from "@/lib/cr-actions";
import type { MyClass } from "@/lib/cr-data";
import { useConfirm } from "@/lib/confirm";

export function EditClassButton({ group }: { group: MyClass }) {
  const update = useUpdateClass();
  const confirmAction = useConfirm();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? "").trim();
    const accepted = await confirmAction({
      title: "Save changes to your class?",
      message: "Students will see the updated details. Your registration code does not change.",
      confirmLabel: "Save changes",
    });
    if (!accepted) return;
    setMessage("");
    update.mutate(
      {
        id: group.id,
        name: value("name"),
        department: value("department"),
        programme: value("programme"),
        level: value("level"),
        academicSession: value("academicSession"),
        semester: value("semester"),
      },
      { onSuccess: () => setOpen(false), onError: (error) => setMessage(error.message) },
    );
  }

  return (
    <>
      <Button type="button" variant="outline" className="rc-button rc-button-outline rc-row-button" onClick={() => setOpen(true)}>
        Edit details
      </Button>
      {open && (
        <Dialog title="Edit class details" eyebrow="YOUR CLASS" onClose={() => setOpen(false)}>
          <form className="rc-dialog-form" onSubmit={(event) => void submit(event)}>
            <FormField label="CLASS GROUP NAME" name="name" defaultValue={group.name} />
            <FormField label="DEPARTMENT" name="department" defaultValue={group.department} />
            <FormField label="PROGRAMME" name="programme" defaultValue={group.programme} />
            <FormField label="LEVEL" name="level" defaultValue={group.level} />
            <FormField label="ACADEMIC SESSION" name="academicSession" defaultValue={group.academic_session} />
            <FormField label="SEMESTER" name="semester" defaultValue={group.semester} />
            {message && (
              <p className="rc-form-notice" role="alert">
                {message}
              </p>
            )}
            <div className="rc-dialog-actions">
              <Button type="button" variant="outline" className="rc-button rc-button-outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="rc-button rc-button-primary" disabled={update.isPending}>
                {update.isPending ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
