import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Модерация для колокольчика (не для «Входящих»): решения по своим отметкам и историям, а админу —
 * сколько ждёт проверки. Читается клиентом пользователя (RLS: свои map_points и story_submissions);
 * счётчики для админа — только после серверной проверки has_role.
 */
export const getNotifications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase;
    const [role, marks, stories] = await Promise.all([
      db.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      db
        .from("map_points")
        .select("id,country,city,status,moderation_note,reviewed_at")
        .eq("user_id", context.userId)
        .in("status", ["approved", "rejected"])
        .not("reviewed_at", "is", null)
        .order("reviewed_at", { ascending: false })
        .limit(20),
      db
        .from("story_submissions")
        .select("id,status,updated_at,families(name,slug)")
        .eq("user_id", context.userId)
        .in("status", ["accepted", "rejected"])
        .order("updated_at", { ascending: false })
        .limit(20),
    ]);
    if (marks.error || stories.error) throw new Error("Не удалось загрузить уведомления");
    const events = [
      ...marks.data.map((mark) => ({
        id: `mark:${mark.id}:${mark.status}`,
        kind: "mark" as const,
        status: mark.status as "approved" | "rejected",
        place: mark.city?.trim() || mark.country,
        note: mark.moderation_note ?? "",
        at: mark.reviewed_at as string,
        family: null as { name: string; slug: string } | null,
      })),
      ...stories.data.map((story) => ({
        id: `story:${story.id}:${story.status}`,
        kind: "story" as const,
        status: story.status as "accepted" | "rejected",
        place: "",
        note: "",
        at: story.updated_at,
        family: (story.families as { name: string; slug: string } | null) ?? null,
      })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    let pending: { marks: number; stories: number; reports: number } | null = null;
    if (role.data === true) {
      const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
      const count = async (query: PromiseLike<{ count: number | null; error: unknown }>) => {
        const result = await query;
        if (result.error) throw new Error("Не удалось посчитать очередь");
        return result.count ?? 0;
      };
      const [pendingMarks, pendingStories, openReports] = await Promise.all([
        count(admin.from("map_points").select("id", { count: "exact", head: true }).eq("status", "pending")),
        count(admin.from("story_submissions").select("id", { count: "exact", head: true }).eq("status", "pending")),
        count(admin.from("conversation_reports").select("id", { count: "exact", head: true }).eq("status", "open")),
      ]);
      pending = { marks: pendingMarks, stories: pendingStories, reports: openReports };
    }
    return { events, pending };
  });
