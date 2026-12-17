"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/lib/action-state";
import { requireProfile } from "@/lib/auth/dal";
import { allow, TOO_MANY } from "@/lib/security/rate-limit";
import { MAX_RECEIPT_BYTES, RECEIPT_TYPES, safeFileName, sniffReceiptType } from "@/lib/files";

const MAX_PER_TRANSACTION = 5;
const idSchema = z.string().uuid();

export async function uploadReceiptAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, workspace, user } = await requireProfile();
  if (!(await allow("receiptUpload", user.id))) return { error: TOO_MANY };
  const txnId = idSchema.safeParse(formData.get("transactionId"));
  if (!txnId.success) return { error: "Transaction not found." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo or PDF of the receipt." };
  if (file.size > MAX_RECEIPT_BYTES) return { error: "Receipts can be up to 10 MB." };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffReceiptType(bytes);
  if (!mime) return { error: "Receipts must be JPEG, PNG, WebP or PDF files." };

  const [{ data: txn }, { count }] = await Promise.all([
    supabase.from("transactions").select("id").eq("id", txnId.data).eq("workspace_id", workspace.id).is("deleted_at", null).maybeSingle(),
    supabase.from("attachments").select("id", { count: "exact", head: true }).eq("transaction_id", txnId.data),
  ]);
  if (!txn) return { error: "Transaction not found." };
  if ((count ?? 0) >= MAX_PER_TRANSACTION) return { error: `A transaction can have up to ${MAX_PER_TRANSACTION} receipts.` };

  const path = `${workspace.id}/${txn.id}/${randomUUID()}.${RECEIPT_TYPES[mime]}`;
  const up = await supabase.storage.from("receipts").upload(path, bytes, { contentType: mime, upsert: false });
  if (up.error) return { error: "We could not upload the receipt. Please try again." };
  const { error } = await supabase.from("attachments").insert({
    workspace_id: workspace.id,
    transaction_id: txn.id,
    storage_path: path,
    file_name: safeFileName(file.name),
    mime_type: mime,
    size_bytes: bytes.byteLength,
  });
  if (error) {
    await supabase.storage.from("receipts").remove([path]);
    return { error: "We could not save the receipt. Please try again." };
  }
  revalidatePath(`/transactions/${txn.id}`);
  return { success: "Receipt added." };
}

export async function deleteReceiptAction(formData: FormData) {
  const { supabase } = await requireProfile();
  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return;
  const { data: att } = await supabase.from("attachments").select("id, storage_path, transaction_id").eq("id", id.data).maybeSingle();
  if (!att) return;
  const { error } = await supabase.storage.from("receipts").remove([att.storage_path]);
  if (!error) await supabase.from("attachments").delete().eq("id", att.id);
  revalidatePath(`/transactions/${att.transaction_id}`);
}
