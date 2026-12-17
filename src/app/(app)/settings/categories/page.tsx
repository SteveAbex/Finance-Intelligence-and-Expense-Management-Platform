import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { requireProfile } from "@/lib/auth/dal";
import { CATEGORY_KINDS } from "@/lib/reference";
import { CategoryRow, NewCategoryForm, type CategoryItem } from "./category-forms";

export const metadata: Metadata = { title: "Categories" };

export default async function CategoriesPage() {
  const { supabase, workspace } = await requireProfile();
  const { data } = await supabase.from("categories")
    .select("id, name, applies_to, parent_id, is_essential, is_fixed, archived_at, sort_order")
    .eq("workspace_id", workspace.id).order("sort_order").order("name");
  const all = data ?? [];
  const tops = all.filter((c) => !c.parent_id);
  const childrenOf = (id: string) => all.filter((c) => c.parent_id === id);

  return (
    <>
      <PageHeader title="Categories" description="Organise income and spending your way. Archived categories stay on past records." />
      <Card className="mb-6">
        <h2 className="mb-4 font-semibold">Add a category</h2>
        <NewCategoryForm parents={tops.filter((t) => !t.archived_at).map((t) => ({ id: t.id, name: t.name, applies_to: t.applies_to }))} />
      </Card>
      <div className="flex flex-col gap-6">
        {CATEGORY_KINDS.map((kind) => {
          const active = tops.filter((t) => t.applies_to === kind.value && !t.archived_at);
          const archived = tops.filter((t) => t.applies_to === kind.value && t.archived_at);
          if (active.length + archived.length === 0) return null;
          const rows: { item: CategoryItem; first: boolean; last: boolean }[] = [];
          [...active, ...archived].forEach((t, i, list) => {
            const kids = childrenOf(t.id);
            const activeIdx = active.indexOf(t);
            rows.push({
              item: { id: t.id, name: t.name, applies_to: t.applies_to, is_essential: t.is_essential, is_fixed: t.is_fixed, archived: !!t.archived_at, hasChildren: kids.length > 0, isChild: false },
              first: activeIdx === 0, last: activeIdx === active.length - 1 || list.length === 1,
            });
            const activeKids = kids.filter((k) => !k.archived_at);
            kids.forEach((k) => rows.push({
              item: { id: k.id, name: k.name, applies_to: k.applies_to, is_essential: k.is_essential, is_fixed: k.is_fixed, archived: !!k.archived_at, hasChildren: false, isChild: true },
              first: activeKids.indexOf(k) === 0, last: activeKids.indexOf(k) === activeKids.length - 1,
            }));
          });
          return (
            <Card key={kind.value} aria-labelledby={`k-${kind.value}`}>
              <h2 id={`k-${kind.value}`} className="mb-1 font-semibold">{kind.label}</h2>
              <ul className="divide-y divide-border">
                {rows.map((r) => <CategoryRow key={r.item.id} {...r} />)}
              </ul>
            </Card>
          );
        })}
      </div>
    </>
  );
}
