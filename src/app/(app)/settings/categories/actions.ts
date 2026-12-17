"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth/dal";
import { categorySchema, fieldErrors } from "@/lib/validation";
import { echo, type ActionState } from "@/lib/action-state";

const idSchema = z.string().uuid();
const tri = (v: "" | "yes" | "no") => (v === "" ? null : v === "yes");

function dbError(code: string | undefined, message?: string): ActionState {
  if (code === "23505") return { fieldErrors: { name: ["A category with this name already exists here"] } };
  if (code === "23514") return { error: message ?? "That change is not allowed." };
  if (code === "23503") return { error: "This category is in use and cannot be deleted. Archive it instead." };
  return { error: "We could not save this category. Please try again." };
}

export async function createCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, workspace } = await requireProfile();
  const parsed = categorySchema.safeParse(Object.fromEntries(formData));
  const keep = echo(formData, ["name", "appliesTo", "parentId", "essential", "fixed"]);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values: keep };
  const c = parsed.data;
  const { error } = await supabase.from("categories").insert({
    workspace_id: workspace.id,
    name: c.name,
    applies_to: c.appliesTo,
    parent_id: c.parentId || null,
    is_essential: tri(c.essential),
    is_fixed: tri(c.fixed),
    sort_order: 1000,
  });
  if (error) return { ...dbError(error.code, error.message), values: keep };
  revalidatePath("/settings/categories");
  return { success: `Added ${c.name}.` };
}

const updateSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1, "Name is required").max(60),
  essential: z.enum(["", "yes", "no"]).default(""),
  fixed: z.enum(["", "yes", "no"]).default(""),
});

export async function updateCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireProfile();
  const parsed = updateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const { data, error } = await supabase.from("categories")
    .update({ name: parsed.data.name, is_essential: tri(parsed.data.essential), is_fixed: tri(parsed.data.fixed) })
    .eq("id", parsed.data.id).select("id");
  if (error) return dbError(error.code, error.message);
  if (!data?.length) return { error: "Category not found." };
  revalidatePath("/settings/categories");
  return { success: "Saved." };
}

export async function setCategoryArchivedAction(formData: FormData) {
  const { supabase } = await requireProfile();
  const id = idSchema.parse(formData.get("id"));
  const archive = formData.get("archive") === "1";
  const at = archive ? new Date().toISOString() : null;
  await supabase.from("categories").update({ archived_at: at }).eq("id", id);
  if (archive) await supabase.from("categories").update({ archived_at: at }).eq("parent_id", id).is("archived_at", null);
  revalidatePath("/settings/categories");
}

export async function deleteCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireProfile();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: "Category not found." };
  const { error } = await supabase.from("categories").delete().eq("id", id.data);
  if (error) {
    if (error.code === "23503") return { error: "Delete or move its subcategories first, or archive it instead." };
    return dbError(error.code);
  }
  revalidatePath("/settings/categories");
  return { success: "Deleted." };
}

/** Swaps sort order with the neighbouring sibling (same parent and kind). */
export async function moveCategoryAction(formData: FormData) {
  const { supabase, workspace } = await requireProfile();
  const id = idSchema.parse(formData.get("id"));
  const dir = formData.get("dir") === "up" ? "up" : "down";
  const { data: me } = await supabase.from("categories").select("id, parent_id, applies_to, sort_order").eq("id", id).single();
  if (!me) return;
  let q = supabase.from("categories").select("id, sort_order").eq("workspace_id", workspace.id).eq("applies_to", me.applies_to).is("archived_at", null);
  q = me.parent_id ? q.eq("parent_id", me.parent_id) : q.is("parent_id", null);
  const { data: siblings } = await q.order("sort_order").order("name");
  if (!siblings) return;
  const idx = siblings.findIndex((s) => s.id === id);
  const swap = siblings[dir === "up" ? idx - 1 : idx + 1];
  if (idx < 0 || !swap) return;
  // Renumber the sibling list so ties cannot block a move.
  const ordered = siblings.map((s) => s.id);
  [ordered[idx], ordered[dir === "up" ? idx - 1 : idx + 1]] = [ordered[dir === "up" ? idx - 1 : idx + 1], ordered[idx]];
  await Promise.all(ordered.map((sid, i) => supabase.from("categories").update({ sort_order: (i + 1) * 10 }).eq("id", sid)));
  revalidatePath("/settings/categories");
}
