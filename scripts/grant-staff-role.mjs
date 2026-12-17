#!/usr/bin/env node
// Gives (or removes) a staff role for an existing account. Use it once to create the first super
// administrator; after that, super administrators manage roles in the admin area (which is audited).
//
//   node --env-file=.env.local scripts/grant-staff-role.mjs person@example.com super_admin
//   node --env-file=.env.local scripts/grant-staff-role.mjs person@example.com none
import { createClient } from "@supabase/supabase-js";

const [email, role] = process.argv.slice(2);
const ROLES = ["support_advisor", "platform_admin", "super_admin", "none"];
if (!email || !ROLES.includes(role)) {
  console.error(`Usage: grant-staff-role.mjs <email> <${ROLES.join("|")}>`);
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set.");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

let user = null;
for (let page = 1; !user; page++) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) throw error;
  user = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase()) ?? null;
  if (data.users.length < 1000) break;
}
if (!user) {
  console.error("No account with that email. The person must sign up first.");
  process.exit(1);
}
if (role === "none") {
  const { error } = await db.from("staff_roles").delete().eq("user_id", user.id);
  if (error) throw error;
} else {
  const { error } = await db.from("staff_roles").upsert({ user_id: user.id, role }, { onConflict: "user_id" });
  if (error) throw error;
}
await db.from("audit_log").insert({
  actor_role: "system", action: role === "none" ? "staff.role_revoked" : "staff.role_granted",
  target_user_id: user.id, target_type: "user", target_id: user.id, details: { role, via: "script" },
});
console.log(role === "none" ? "Staff access removed." : `Role ${role} granted. The person must turn on two-step verification before using the admin area.`);
