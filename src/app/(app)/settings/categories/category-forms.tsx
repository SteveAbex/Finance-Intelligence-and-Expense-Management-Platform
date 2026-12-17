"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import { CATEGORY_KINDS } from "@/lib/reference";
import { createCategoryAction, deleteCategoryAction, moveCategoryAction, setCategoryArchivedAction, updateCategoryAction } from "./actions";

type Parent = { id: string; name: string; applies_to: string };

function TriSelect({ id, name, defaultValue, labels }: { id: string; name: string; defaultValue: string; labels: [string, string] }) {
  return (
    <Select id={id} name={name} defaultValue={defaultValue}>
      <option value="">Not set</option>
      <option value="yes">{labels[0]}</option>
      <option value="no">{labels[1]}</option>
    </Select>
  );
}

export function NewCategoryForm({ parents }: { parents: Parent[] }) {
  const [state, action] = useActionState(createCategoryAction, initialState);
  const [kind, setKind] = useState("expense");
  const ref = useRef<HTMLFormElement>(null);
  const fe = state.fieldErrors ?? {};
  useEffect(() => { if (state.success) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="grid gap-3 sm:grid-cols-6" noValidate>
      {state.error && <div className="sm:col-span-6"><Alert tone="error">{state.error}</Alert></div>}
      {state.success && <div className="sm:col-span-6"><Alert tone="success">{state.success}</Alert></div>}
      <div className="sm:col-span-2">
        <Field label="Name" htmlFor="c-name" error={fe.name}>
          <Input id="c-name" name="name" maxLength={60} required defaultValue={state.values?.name} aria-invalid={!!fe.name} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Type" htmlFor="c-kind" error={fe.appliesTo}>
          <Select id="c-kind" name="appliesTo" value={kind} onChange={(e) => setKind(e.target.value)}>
            {CATEGORY_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </Select>
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Subcategory of" htmlFor="c-parent" error={fe.parentId}>
          <Select id="c-parent" name="parentId" defaultValue="">
            <option value="">None (top level)</option>
            {parents.filter((p) => p.applies_to === kind).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
      </div>
      {kind === "expense" && (
        <>
          <div className="sm:col-span-3">
            <Field label="Essential or discretionary" htmlFor="c-ess"><TriSelect id="c-ess" name="essential" defaultValue="" labels={["Essential", "Discretionary"]} /></Field>
          </div>
          <div className="sm:col-span-3">
            <Field label="Fixed or variable" htmlFor="c-fix"><TriSelect id="c-fix" name="fixed" defaultValue="" labels={["Fixed", "Variable"]} /></Field>
          </div>
        </>
      )}
      <div className="sm:col-span-6"><SubmitButton>Add category</SubmitButton></div>
    </form>
  );
}

export type CategoryItem = {
  id: string; name: string; applies_to: string; is_essential: boolean | null; is_fixed: boolean | null; archived: boolean; hasChildren: boolean; isChild: boolean;
};

const tri = (v: boolean | null) => (v === null ? "" : v ? "yes" : "no");

export function CategoryRow({ item, first, last }: { item: CategoryItem; first: boolean; last: boolean }) {
  const [editing, setEditing] = useState(false);
  const [state, action] = useActionState(updateCategoryAction, initialState);
  const [delState, delAction] = useActionState(deleteCategoryAction, initialState);
  const fe = state.fieldErrors ?? {};
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state.success) setEditing(false);
  }
  const tags = [
    item.is_essential === true && "Essential", item.is_essential === false && "Discretionary",
    item.is_fixed === true && "Fixed", item.is_fixed === false && "Variable",
  ].filter(Boolean) as string[];

  return (
    <li className={item.isChild ? "py-2 pl-6" : "py-2.5"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <span className={item.isChild ? "text-sm" : "text-sm font-medium"}>{item.isChild ? "↳ " : ""}{item.name}</span>
          {item.archived && <span className="ml-2 rounded bg-surface-2 px-1.5 py-0.5 text-xs text-muted">Archived</span>}
          {tags.length > 0 && <span className="ml-2 text-xs text-muted">{tags.join(" · ")}</span>}
        </div>
        <div className="flex items-center gap-1">
          {!item.archived && (
            <>
              <form action={moveCategoryAction}><input type="hidden" name="id" value={item.id} /><input type="hidden" name="dir" value="up" />
                <Button variant="ghost" className="min-h-9 px-2" disabled={first} aria-label={`Move ${item.name} up`}>↑</Button></form>
              <form action={moveCategoryAction}><input type="hidden" name="id" value={item.id} /><input type="hidden" name="dir" value="down" />
                <Button variant="ghost" className="min-h-9 px-2" disabled={last} aria-label={`Move ${item.name} down`}>↓</Button></form>
              <Button variant="ghost" className="min-h-9 px-2" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>{editing ? "Close" : "Edit"}</Button>
            </>
          )}
          <form action={setCategoryArchivedAction}>
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="archive" value={item.archived ? "0" : "1"} />
            <Button variant="ghost" className="min-h-9 px-2">{item.archived ? "Restore" : "Archive"}</Button>
          </form>
          {item.archived && !item.hasChildren && (
            <form action={delAction} onSubmit={(e) => { if (!confirm(`Delete ${item.name} permanently?`)) e.preventDefault(); }}>
              <input type="hidden" name="id" value={item.id} />
              <Button variant="ghost" className="min-h-9 px-2 text-danger">Delete</Button>
            </form>
          )}
        </div>
      </div>
      {delState.error && <div className="mt-2"><Alert tone="error">{delState.error}</Alert></div>}
      {editing && (
        <form action={action} className="mt-2 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-3" noValidate>
          <input type="hidden" name="id" value={item.id} />
          {state.error && <div className="sm:col-span-3"><Alert tone="error">{state.error}</Alert></div>}
          <Field label="Name" htmlFor={`n-${item.id}`} error={fe.name}>
            <Input id={`n-${item.id}`} name="name" defaultValue={item.name} maxLength={60} />
          </Field>
          {item.applies_to === "expense" ? (
            <>
              <Field label="Essential or discretionary" htmlFor={`e-${item.id}`}><TriSelect id={`e-${item.id}`} name="essential" defaultValue={tri(item.is_essential)} labels={["Essential", "Discretionary"]} /></Field>
              <Field label="Fixed or variable" htmlFor={`f-${item.id}`}><TriSelect id={`f-${item.id}`} name="fixed" defaultValue={tri(item.is_fixed)} labels={["Fixed", "Variable"]} /></Field>
            </>
          ) : (
            <><input type="hidden" name="essential" value="" /><input type="hidden" name="fixed" value="" /></>
          )}
          <div className="sm:col-span-3"><SubmitButton>Save</SubmitButton></div>
        </form>
      )}
    </li>
  );
}
