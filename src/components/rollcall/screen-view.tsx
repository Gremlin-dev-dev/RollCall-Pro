import { SECTION_COPY, ROLE_LABELS, type Role, type Section } from "@/components/rollcall/model";
import { AdminScreens } from "@/components/rollcall/admin-screens";
import { CrScreens } from "@/components/rollcall/cr-screens";
import { NotificationsPanel } from "@/components/rollcall/notifications-panel";
import { ReportsScreen } from "@/components/rollcall/reports-screen";
import { ADMIN_SECTIONS, CR_SECTIONS, STUDENT_SECTIONS } from "@/components/rollcall/sections";
import { StudentScreens } from "@/components/rollcall/student-screens";

type Props = { role: Role; section: Section; onNavigate: (section: Section) => void };

export function ScreenView({ role, section, onNavigate }: Props) {
  const page = SECTION_COPY[section] ?? { title: "Workspace", description: "Current attendance workspace." };

  return (
        <div key={section} className="rc-screen">
      <div className="rc-page-heading">
        <div>
          <p className="rc-eyebrow">{ROLE_LABELS[role]}</p>
          <h1>{page.title}</h1>
          <p className="rc-page-description">{page.description}</p>
        </div>
      </div>

      {role === "admin" && ADMIN_SECTIONS.includes(section) && <AdminScreens section={section} onNavigate={onNavigate} />}
      {role === "cr" && CR_SECTIONS.includes(section) && <CrScreens section={section} onNavigate={onNavigate} />}
      {role === "cr" && section === "reports" && <ReportsScreen />}
      {role === "student" && STUDENT_SECTIONS.includes(section) && <StudentScreens section={section} onNavigate={onNavigate} />}
      {section.includes("notifications") && <NotificationsPanel />}
    </div>
  );
}
