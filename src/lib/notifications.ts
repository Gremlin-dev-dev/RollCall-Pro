import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

export type NotificationRow = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  read_at: string | null;
  created_at: string;
};

const KEY = ["notifications"] as const;

export function useNotifications() {
  return useQuery({
    queryKey: [...KEY, "list"],
    refetchInterval: 30_000,
    queryFn: async (): Promise<NotificationRow[]> => {
      const { data, error } = await supabase
        .from("notifications")
        .select("id, type, title, body, read_at, created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      return (data ?? []) as NotificationRow[];
    },
  });
}

export function useUnreadCount() {
  return useQuery({
    queryKey: [...KEY, "unread"],
    refetchInterval: 30_000,
    queryFn: async (): Promise<number> => {
      const { count, error } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .is("read_at", null);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });
}

export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string | "all") => {
      const base = supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
      const { error } = id === "all" ? await base : await base.eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
}
