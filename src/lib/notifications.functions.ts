import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { openThreadCount, type SupportMessageRow } from "./support-threads";

/**
 * Модерация для колокольчика (не для «Входящих»): решения по своим отметкам и историям, а админу —
 * сколько ждёт проверки. Читается клиентом пользователя (RLS: свои map_points и story_submissions);
 * счётчики для админа — только после серверной проверки has_role.
 */
export const getNotifications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase;
    const [role, moderator, marks, stories, support] = await Promise.all([
      db.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      db.rpc("has_role", { _user_id: context.userId, _role: "moderator" }),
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
      // Ответы поддержки на свои обращения (у сотрудников RLS шире, поэтому фильтр по автору обращения).
      (db as unknown as { from: (table: string) => any })
        .from("support_replies")
        .select("id,created_at,read_at,support_messages!inner(user_id)")
        .eq("from_staff", true)
        .eq("support_messages.user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    if (marks.error || stories.error) throw new Error("Не удалось загрузить уведомления");
    // Нет таблицы (миграция ещё не применена) — колокольчик работает без ответов поддержки.
    const supportReplies = (support.error ? [] : (support.data ?? [])) as { id: string; created_at: string; read_at: string | null }[];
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
      ...supportReplies.map((reply) => ({
        id: `support:${reply.id}`,
        kind: "support" as const,
        status: (reply.read_at ? "read" : "unread") as "read" | "unread",
        place: "",
        note: "",
        at: reply.created_at,
        family: null as { name: string; slug: string } | null,
      })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    let pending: { marks: number; stories: number; reports: number; support: number } | null = null;
    const staff = role.data === true || moderator.data === true;
    if (staff) {
      const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
      const count = async (query: PromiseLike<{ count: number | null; error: unknown }>) => {
        const result = await query;
        if (result.error) throw new Error("Не удалось посчитать очередь");
        return result.count ?? 0;
      };
      const isAdmin = role.data === true;
      const zero = Promise.resolve(0);
      const openSupport = (admin as unknown as { from: (table: string) => any })
        .from("support_messages")
        .select("id,user_id,body,status,created_at")
        .eq("status", "open")
        .limit(500)
        .then((result: { data: SupportMessageRow[] | null; error: unknown }) => (result.error ? 0 : openThreadCount(result.data ?? [])));
      const [pendingMarks, pendingStories, openReports, supportOpen] = await Promise.all([
        isAdmin ? count(admin.from("map_points").select("id", { count: "exact", head: true }).eq("status", "pending")) : zero,
        isAdmin ? count(admin.from("story_submissions").select("id", { count: "exact", head: true }).eq("status", "pending")) : zero,
        isAdmin ? count(admin.from("conversation_reports").select("id", { count: "exact", head: true }).eq("status", "open")) : zero,
        openSupport as Promise<number>,
      ]);
      pending = { marks: pendingMarks, stories: pendingStories, reports: openReports, support: supportOpen };
    }
    return { events, pending };
  });
