import { createServerFn } from "@tanstack/react-start";
import { allRows } from "./all-rows";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { familyKey } from "./family-normalization";

/**
 * Admin queue «Связи фамилий»: drafts from the scanner (and later from participants) wait here.
 * Every read and write checks has_role on the server; the database trigger repeats the checks
 * that make an approval valid, so the client can never publish a link the checks reject.
 */
async function assertAdmin(context: { supabase: any; userId: string }) {
  const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (role.error || !role.data) throw new Error("Нет прав администратора");
}

export const getLineageQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const db = context.supabase;
    const [claims, families, documents, cards] = await Promise.all([
      allRows((a, b) =>
        db
          .from("lineage_claims")
          .select("id,relation,subject_family_id,subject_name,object_family_id,object_name,subject_ancestor_id,object_ancestor_id,source_card_id,source_document_id,source_page_index,page,quote,origin,status,reason,checks,created_at,reviewed_at")
          .neq("status", "archived")
          .order("source_document_id")
          .order("source_page_index")
          .order("created_at")
          .order("id")
          .range(a, b),
      ),
      allRows((a, b) => db.from("families").select("id,name,slug,is_stub").order("name").order("id").range(a, b)),
      db.from("source_documents").select("id,citation,title,publication_year"),
      allRows((a, b) => db.from("surname_cards").select("id,title,source_title,source_url,type").order("id").range(a, b)),
    ]);
    if (claims.error || families.error || documents.error || cards.error) throw new Error("Не удалось загрузить очередь связей");
    // Источники-сайты (lostosetia.ru): «печатная страница» — это адрес объекта, в черновике номера страницы нет.
    const webDocuments = [...new Set(claims.data.filter((c: any) => c.source_document_id && !c.page).map((c: any) => c.source_document_id as string))];
    const webPages = webDocuments.length
      ? await db.from("source_pages").select("document_id,page_index,printed_page").in("document_id", webDocuments).like("printed_page", "https://%")
      : { data: [], error: null };
    if (webPages.error) throw new Error("Не удалось загрузить очередь связей");
    const pageLinks: Record<string, string> = {};
    for (const page of webPages.data as { document_id: string; page_index: number; printed_page: string }[]) pageLinks[`${page.document_id}|${page.page_index}`] = page.printed_page;
    return { claims: claims.data, families: families.data, documents: documents.data, cards: cards.data, pageLinks };
  });

const ids = z.array(z.string().uuid()).min(1).max(500);
const lineageInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), ids }),
  z.object({ action: z.literal("reject"), ids, reason: z.string().trim().min(3).max(500) }),
  z.object({
    action: z.literal("fix"),
    id: z.string().uuid(),
    relation: z.enum(["branched_from", "related_unspecified"]),
    swap: z.boolean(),
    page: z.string().trim().regex(/^\d{1,4}$/).nullable(),
  }),
  z.object({ action: z.literal("stub"), name: z.string().trim().min(3).max(100).regex(/^[\p{L}-]+$/u) }),
  z.object({ action: z.literal("ancestor"), name: z.string().trim().min(2).max(100).regex(/^[\p{L}' -]+$/u) }),
]);

export const editLineage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => lineageInput.parse(value))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const db = context.supabase;
    const reviewed = { reviewed_by: context.userId, reviewed_at: new Date().toISOString() };

    if (data.action === "approve") {
      // One by one, so a link the database refuses does not hold back the rest of the batch.
      const failed: { id: string; message: string }[] = [];
      for (const id of data.ids) {
        const result = await db.from("lineage_claims").update({ status: "approved", ...reviewed }).eq("id", id).eq("status", "draft");
        if (result.error) failed.push({ id, message: result.error.message });
      }
      return { done: data.ids.length - failed.length, failed };
    }

    if (data.action === "reject") {
      const result = await db.from("lineage_claims").update({ status: "rejected", reason: data.reason, ...reviewed }).in("id", data.ids).eq("status", "draft");
      if (result.error) throw new Error(result.error.message);
      return { done: data.ids.length, failed: [] };
    }

    if (data.action === "fix") {
      const current = await db.from("lineage_claims").select("*").eq("id", data.id).eq("status", "draft").maybeSingle();
      if (current.error || !current.data) throw new Error("Черновик не найден");
      const c = current.data;
      const patch = {
        relation: data.relation,
        page: data.page,
        ...(data.swap
          ? { subject_family_id: c.object_family_id, subject_name: c.object_name, object_family_id: c.subject_family_id, object_name: c.subject_name }
          : {}),
        reason: `${c.reason ?? ""}${c.reason ? "; " : ""}поправлено вручную${data.page && data.page !== c.page ? `, страница ${data.page}` : ""}`.slice(0, 1000),
      };
      const result = await db.from("lineage_claims").update(patch).eq("id", data.id);
      if (result.error) throw new Error(result.error.code === "23505" ? "Такая связь из этого места источника уже есть" : result.error.message);
      return { done: 1, failed: [] };
    }

    if (data.action === "ancestor") {
      // Forefather named in «потомки предка» drafts: created only by this explicit action and linked to
      // every draft that names him; an existing ancestor with the same name is reused, not duplicated.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const drafts = await supabaseAdmin
        .from("lineage_claims")
        .select("id")
        .eq("status", "draft")
        .eq("relation", "descends_from")
        .is("object_ancestor_id", null)
        .eq("object_name", data.name);
      if (drafts.error) throw new Error(drafts.error.message);
      if (!drafts.data.length) throw new Error("Нет черновиков с этим предком");
      const same = await supabaseAdmin.from("ancestors").select("id").ilike("name", data.name);
      if (same.error) throw new Error(same.error.message);
      if (same.data.length > 1) throw new Error("В базе несколько предков с этим именем: свяжите черновики вручную");
      let ancestorId = same.data[0]?.id;
      if (!ancestorId) {
        const created = await supabaseAdmin.from("ancestors").insert({ name: data.name, created_from_claim_id: drafts.data[0]!.id }).select("id").single();
        if (created.error) throw new Error(created.error.message);
        ancestorId = created.data.id;
      }
      const linked = await supabaseAdmin.from("lineage_claims").update({ object_ancestor_id: ancestorId }).in("id", drafts.data.map((d) => d.id));
      if (linked.error) throw new Error(linked.error.message);
      return { done: drafts.data.length, failed: [], created: same.data.length === 0 };
    }

    // Stub: a surname the source names but the catalogue lacks. Created only by this explicit action,
    // with the spelling from the source, through the atomic resolver; drafts naming it are linked to it.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const name = data.name;
    const mentions = await supabaseAdmin
      .from("lineage_claims")
      .select("id,subject_name,object_name,subject_family_id,object_family_id")
      .eq("status", "draft")
      .or(`and(subject_family_id.is.null,subject_name.eq.${JSON.stringify(name)}),and(object_family_id.is.null,object_name.eq.${JSON.stringify(name)})`);
    if (mentions.error) throw new Error(mentions.error.message);
    if (!mentions.data.length) throw new Error("Нет черновиков с этой фамилией");
    const existing = await supabaseAdmin.from("families").select("id").eq("canonical_key", familyKey(name)).maybeSingle();
    const resolved = await supabaseAdmin.rpc("resolve_family", { _name: name });
    if (resolved.error || !resolved.data) throw new Error(resolved.error?.message ?? "Не удалось создать фамилию");
    const familyId = resolved.data as string;
    if (!existing.data) {
      const stub = await supabaseAdmin.from("families").update({ is_stub: true, stub_source_claim_id: mentions.data[0]!.id }).eq("id", familyId);
      if (stub.error) throw new Error(stub.error.message);
    }
    const failed: { id: string; message: string }[] = [];
    for (const claim of mentions.data) {
      const patch = {
        ...(claim.subject_family_id === null && claim.subject_name === name ? { subject_family_id: familyId } : {}),
        ...(claim.object_family_id === null && claim.object_name === name ? { object_family_id: familyId } : {}),
      };
      const result = await supabaseAdmin.from("lineage_claims").update(patch).eq("id", claim.id);
      if (result.error) failed.push({ id: claim.id, message: result.error.message });
    }
    return { done: mentions.data.length - failed.length, failed, familyId, created: !existing.data };
  });
