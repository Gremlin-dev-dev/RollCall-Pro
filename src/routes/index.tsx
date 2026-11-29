import { createFileRoute } from "@tanstack/react-router";
import { RollCallApp } from "@/components/rollcall/app";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ROLLCALL PRO — Attendance portal" },
      { name: "description", content: "A university attendance management portal for administrators, class representatives, and students." },
      { property: "og:title", content: "ROLLCALL PRO — Attendance portal" },
      { property: "og:description", content: "A university attendance management portal for administrators, class representatives, and students." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return <RollCallApp />;
}
