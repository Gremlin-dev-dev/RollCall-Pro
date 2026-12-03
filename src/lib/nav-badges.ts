import { useQuery } from "@tanstack/react-query";

import type { Role } from "@/components/rollcall/model";
import { useUnreadCount } from "@/lib/notifications";
import { supabase } from "@/lib/supabase";

/** Small red numbers for the navigation, keyed by section id. */
export function useNavBadges(role: Role): Record<string, number> {
  const unread = useUnreadCount().data ?? 0;

  // Same query keys as the dashboard statistics, so the numbers are shared, not fetched twice.
  const admin = useQuery({
    queryKey: ["admin", "stats"],
    enabled: role === "admin",
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_stats");
      if (error) throw new Error(error.message);
      return data as { pending_applications: number };
    },
  });
  const cr = useQuery({
    queryKey: ["cr", "stats"],
    enabled: role === "cr",
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("cr_stats");
      if (error) throw new Error(error.message);
      return data as { pending_verification: number; pending_late: number };
    },
  });
  const deviceRequests = useQuery({
    queryKey: ["cr", "device-requests-count"],
    enabled: role === "cr",
    refetchInterval: 60_000,
    queryFn: async () => {
      const { count, error } = await supabase.from("student_devices").select("id", { count: "exact", head: true }).eq("status", "pending");
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });

  return {
    [`${role}-notifications`]: unread,
    applications: admin.data?.pending_applications ?? 0,
    "class-students": (cr.data?.pending_verification ?? 0) + (deviceRequests.data ?? 0),
    "late-attendance": cr.data?.pending_late ?? 0,
  };
}
