"use client";

import { useActionState } from "react";
import { Alert, Input, Select } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { initialState } from "@/lib/action-state";
import { setStaffRoleAction } from "./actions";

export function StaffRoleForm() {
  const [state, action] = useActionState(setStaffRoleAction, initialState);
  return (
    <form key={JSON.stringify(state)} action={action} className="grid gap-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
      <label className="flex flex-col gap-1 text-sm font-medium">Email of an existing account<Input name="email" type="email" required defaultValue={state.values?.email} autoComplete="off" /></label>
      <div className="flex flex-col gap-1 text-sm font-medium"><label htmlFor="f-role">Role</label>
        <Select id="f-role" name="role" defaultValue={state.values?.role ?? "support_advisor"}>
          <option value="support_advisor">Support advisor</option>
          <option value="platform_admin">Platform administrator</option>
          <option value="super_admin">Super administrator</option>
          <option value="none">Remove staff access</option>
        </Select>
      </div>
      <SubmitButton pendingText="Saving…">Save role</SubmitButton>
      <div className="sm:col-span-3">{state.error && <Alert tone="error">{state.error}</Alert>}{state.success && <Alert tone="success">{state.success}</Alert>}</div>
    </form>
  );
}
