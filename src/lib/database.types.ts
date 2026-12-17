
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "advisory_grants": {
                  Row: {
                    "expires_at": string,"granted_at": string,"id": string,"message": string | null,"purpose": string,"revoked_at": string | null,"scope": string,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "expires_at": string,"granted_at"?: string,"id"?: string,"message"?: string | null,"purpose": string,"revoked_at"?: string | null,"scope": string,"user_id": string,"workspace_id": string
                  }
                  Update: {
                    "expires_at"?: string,"granted_at"?: string,"id"?: string,"message"?: string | null,"purpose"?: string,"revoked_at"?: string | null,"scope"?: string,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "advisory_grants_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"advisory_notes": {
                  Row: {
                    "author_id": string | null,"body": string,"created_at": string,"grant_id": string,"id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"body": string,"created_at"?: string,"grant_id": string,"id"?: string,"user_id": string
                  }
                  Update: {
                    "author_id"?: string | null,"body"?: string,"created_at"?: string,"grant_id"?: string,"id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "advisory_notes_grant_id_fkey"
      columns: ["grant_id"]
isOneToOne: false
      referencedRelation: "advisory_grants"
      referencedColumns: ["id"]
    }
                  ]
                },"alerts": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"kind": string,"period_key": string,"read_at": string | null,"ref_id": string,"title": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"kind": string,"period_key": string,"read_at"?: string | null,"ref_id": string,"title": string,"workspace_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"kind"?: string,"period_key"?: string,"read_at"?: string | null,"ref_id"?: string,"title"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "alerts_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"app_errors": {
                  Row: {
                    "digest": string | null,"error_name": string | null,"id": number,"occurred_at": string,"route": string | null,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "digest"?: string | null,"error_name"?: string | null,"id"?: never,"occurred_at"?: string,"route"?: string | null,"source": string
                  }
                  Update: {
                    "digest"?: string | null,"error_name"?: string | null,"id"?: never,"occurred_at"?: string,"route"?: string | null,"source"?: string
                  }
                  Relationships: [
                    
                  ]
                },"attachments": {
                  Row: {
                    "created_at": string,"created_by": string,"file_name": string,"id": string,"mime_type": string,"size_bytes": number,"storage_path": string,"transaction_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"file_name": string,"id"?: string,"mime_type": string,"size_bytes": number,"storage_path": string,"transaction_id": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"file_name"?: string,"id"?: string,"mime_type"?: string,"size_bytes"?: number,"storage_path"?: string,"transaction_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "attachments_transaction_id_fkey"
      columns: ["transaction_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachments_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_role": string,"details": NonNullable<Json>,"id": number,"occurred_at": string,"target_id": string | null,"target_type": string | null,"target_user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_role": string,"details"?: NonNullable<Json>,"id"?: never,"occurred_at"?: string,"target_id"?: string | null,"target_type"?: string | null,"target_user_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_role"?: string,"details"?: NonNullable<Json>,"id"?: never,"occurred_at"?: string,"target_id"?: string | null,"target_type"?: string | null,"target_user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"budgets": {
                  Row: {
                    "alert_threshold_pct": number,"amount_minor": number,"category_id": string | null,"created_at": string,"id": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alert_threshold_pct"?: number,"amount_minor": number,"category_id"?: string | null,"created_at"?: string,"id"?: string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "alert_threshold_pct"?: number,"amount_minor"?: number,"category_id"?: string | null,"created_at"?: string,"id"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budgets_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "budgets_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "applies_to": string,"archived_at": string | null,"color": string | null,"created_at": string,"icon": string | null,"id": string,"is_essential": boolean | null,"is_fixed": boolean | null,"name": string,"parent_id": string | null,"sort_order": number,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "applies_to": string,"archived_at"?: string | null,"color"?: string | null,"created_at"?: string,"icon"?: string | null,"id"?: string,"is_essential"?: boolean | null,"is_fixed"?: boolean | null,"name": string,"parent_id"?: string | null,"sort_order"?: number,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "applies_to"?: string,"archived_at"?: string | null,"color"?: string | null,"created_at"?: string,"icon"?: string | null,"id"?: string,"is_essential"?: boolean | null,"is_fixed"?: boolean | null,"name"?: string,"parent_id"?: string | null,"sort_order"?: number,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "categories_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"consents": {
                  Row: {
                    "granted": boolean,"id": string,"purpose": string,"recorded_at": string,"user_id": string,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "granted": boolean,"id"?: string,"purpose": string,"recorded_at"?: string,"user_id": string,"version": string
                  }
                  Update: {
                    "granted"?: boolean,"id"?: string,"purpose"?: string,"recorded_at"?: string,"user_id"?: string,"version"?: string
                  }
                  Relationships: [
                    
                  ]
                },"currencies": {
                  Row: {
                    "code": string,"minor_units": number,"name": string,"symbol": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"minor_units": number,"name": string,"symbol": string
                  }
                  Update: {
                    "code"?: string,"minor_units"?: number,"name"?: string,"symbol"?: string
                  }
                  Relationships: [
                    
                  ]
                },"data_requests": {
                  Row: {
                    "completed_at": string | null,"id": string,"requested_at": string,"status": string,"type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"id"?: string,"requested_at"?: string,"status"?: string,"type": string,"user_id": string
                  }
                  Update: {
                    "completed_at"?: string | null,"id"?: string,"requested_at"?: string,"status"?: string,"type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"fx_rates": {
                  Row: {
                    "base": string,"quote": string,"rate": number,"rate_date": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base": string,"quote": string,"rate": number,"rate_date": string,"source": string
                  }
                  Update: {
                    "base"?: string,"quote"?: string,"rate"?: number,"rate_date"?: string,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fx_rates_base_fkey"
      columns: ["base"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "fx_rates_quote_fkey"
      columns: ["quote"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    }
                  ]
                },"goal_contributions": {
                  Row: {
                    "amount_minor": number,"created_at": string,"created_by": string,"goal_id": string,"id": string,"note": string | null,"occurred_on": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"created_at"?: string,"created_by"?: string,"goal_id": string,"id"?: string,"note"?: string | null,"occurred_on": string,"workspace_id": string
                  }
                  Update: {
                    "amount_minor"?: number,"created_at"?: string,"created_by"?: string,"goal_id"?: string,"id"?: string,"note"?: string | null,"occurred_on"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "goal_contributions_goal_id_fkey"
      columns: ["goal_id"]
isOneToOne: false
      referencedRelation: "goals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "goal_contributions_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"goals": {
                  Row: {
                    "achieved_at": string | null,"contribution_frequency": string | null,"created_at": string,"currency": string,"id": string,"linked_wallet_id": string | null,"name": string,"starting_minor": number,"status": string,"target_date": string | null,"target_minor": number,"type": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "achieved_at"?: string | null,"contribution_frequency"?: string | null,"created_at"?: string,"currency": string,"id"?: string,"linked_wallet_id"?: string | null,"name": string,"starting_minor"?: number,"status"?: string,"target_date"?: string | null,"target_minor": number,"type": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "achieved_at"?: string | null,"contribution_frequency"?: string | null,"created_at"?: string,"currency"?: string,"id"?: string,"linked_wallet_id"?: string | null,"name"?: string,"starting_minor"?: number,"status"?: string,"target_date"?: string | null,"target_minor"?: number,"type"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "goals_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "goals_linked_wallet_id_fkey"
      columns: ["linked_wallet_id"]
isOneToOne: false
      referencedRelation: "wallet_balances"
      referencedColumns: ["wallet_id"]
    },{
      foreignKeyName: "goals_linked_wallet_id_fkey"
      columns: ["linked_wallet_id"]
isOneToOne: false
      referencedRelation: "wallets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "goals_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"import_batches": {
                  Row: {
                    "column_map": NonNullable<Json>,"created_at": string,"created_by": string,"duplicate_count": number,"file_name": string,"id": string,"imported_count": number,"row_count": number,"skipped_count": number,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "column_map"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string,"duplicate_count"?: number,"file_name": string,"id"?: string,"imported_count"?: number,"row_count": number,"skipped_count"?: number,"workspace_id": string
                  }
                  Update: {
                    "column_map"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string,"duplicate_count"?: number,"file_name"?: string,"id"?: string,"imported_count"?: number,"row_count"?: number,"skipped_count"?: number,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_batches_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"insight_runs": {
                  Row: {
                    "dedupe_keys": (string)[],"fingerprint": string,"ran_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "dedupe_keys"?: (string)[],"fingerprint": string,"ran_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "dedupe_keys"?: (string)[],"fingerprint"?: string,"ran_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "insight_runs_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: true
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"insights": {
                  Row: {
                    "code": string,"confidence": string,"created_at": string,"dedupe_key": string,"facts": NonNullable<Json>,"facts_hash": string,"feedback": string | null,"id": string,"impact_minor": number,"narrative": NonNullable<Json>,"narrative_source": string,"period_key": string,"status": string,"status_changed_at": string | null,"subject_key": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"confidence": string,"created_at"?: string,"dedupe_key": string,"facts": NonNullable<Json>,"facts_hash": string,"feedback"?: string | null,"id"?: string,"impact_minor"?: number,"narrative": NonNullable<Json>,"narrative_source"?: string,"period_key": string,"status"?: string,"status_changed_at"?: string | null,"subject_key": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "code"?: string,"confidence"?: string,"created_at"?: string,"dedupe_key"?: string,"facts"?: NonNullable<Json>,"facts_hash"?: string,"feedback"?: string | null,"id"?: string,"impact_minor"?: number,"narrative"?: NonNullable<Json>,"narrative_source"?: string,"period_key"?: string,"status"?: string,"status_changed_at"?: string | null,"subject_key"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "insights_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_preferences": {
                  Row: {
                    "channels": (string)[],"enabled": boolean,"send_at": string | null,"threshold_minor": number | null,"type": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channels"?: (string)[],"enabled"?: boolean,"send_at"?: string | null,"threshold_minor"?: number | null,"type": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "channels"?: (string)[],"enabled"?: boolean,"send_at"?: string | null,"threshold_minor"?: number | null,"type"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"notifications": {
                  Row: {
                    "channel": string,"created_at": string,"dedupe_key": string,"id": string,"reason": string | null,"status": string,"title": string,"type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": string,"created_at"?: string,"dedupe_key": string,"id"?: string,"reason"?: string | null,"status": string,"title": string,"type": string,"user_id": string
                  }
                  Update: {
                    "channel"?: string,"created_at"?: string,"dedupe_key"?: string,"id"?: string,"reason"?: string | null,"status"?: string,"title"?: string,"type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "base_currency": string | null,"budget_method": string | null,"country_code": string | null,"created_at": string,"discreet_notifications": boolean,"employment_status": string | null,"full_name": string,"fy_start_month": number,"income_frequency": string | null,"income_sources": (string)[],"locale": string,"monthly_budget_minor": number | null,"onboarded_at": string | null,"quiet_hours_end": string,"quiet_hours_start": string,"report_frequency": string,"savings_target_pct": number | null,"theme": string,"time_zone": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_currency"?: string | null,"budget_method"?: string | null,"country_code"?: string | null,"created_at"?: string,"discreet_notifications"?: boolean,"employment_status"?: string | null,"full_name"?: string,"fy_start_month"?: number,"income_frequency"?: string | null,"income_sources"?: (string)[],"locale"?: string,"monthly_budget_minor"?: number | null,"onboarded_at"?: string | null,"quiet_hours_end"?: string,"quiet_hours_start"?: string,"report_frequency"?: string,"savings_target_pct"?: number | null,"theme"?: string,"time_zone"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "base_currency"?: string | null,"budget_method"?: string | null,"country_code"?: string | null,"created_at"?: string,"discreet_notifications"?: boolean,"employment_status"?: string | null,"full_name"?: string,"fy_start_month"?: number,"income_frequency"?: string | null,"income_sources"?: (string)[],"locale"?: string,"monthly_budget_minor"?: number | null,"onboarded_at"?: string | null,"quiet_hours_end"?: string,"quiet_hours_start"?: string,"report_frequency"?: string,"savings_target_pct"?: number | null,"theme"?: string,"time_zone"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_base_currency_fkey"
      columns: ["base_currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"id": string,"last_success_at": string | null,"p256dh": string,"user_agent": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"id"?: string,"last_success_at"?: string | null,"p256dh": string,"user_agent"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"id"?: string,"last_success_at"?: string | null,"p256dh"?: string,"user_agent"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"recurring_rules": {
                  Row: {
                    "auto_post": boolean,"created_at": string,"created_by": string,"ends_on": string | null,"frequency": string,"id": string,"interval_count": number,"next_run_on": string,"paused_at": string | null,"start_on": string,"template": NonNullable<Json>,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auto_post"?: boolean,"created_at"?: string,"created_by"?: string,"ends_on"?: string | null,"frequency": string,"id"?: string,"interval_count"?: number,"next_run_on": string,"paused_at"?: string | null,"start_on": string,"template": NonNullable<Json>,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "auto_post"?: boolean,"created_at"?: string,"created_by"?: string,"ends_on"?: string | null,"frequency"?: string,"id"?: string,"interval_count"?: number,"next_run_on"?: string,"paused_at"?: string | null,"start_on"?: string,"template"?: NonNullable<Json>,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recurring_rules_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"staff_roles": {
                  Row: {
                    "granted_at": string,"granted_by": string | null,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "granted_at"?: string,"granted_by"?: string | null,"role": string,"user_id": string
                  }
                  Update: {
                    "granted_at"?: string,"granted_by"?: string | null,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"tags": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tags_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"transaction_tags": {
                  Row: {
                    "tag_id": string,"transaction_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "tag_id": string,"transaction_id": string
                  }
                  Update: {
                    "tag_id"?: string,"transaction_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "transaction_tags_tag_id_fkey"
      columns: ["tag_id"]
isOneToOne: false
      referencedRelation: "tags"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transaction_tags_transaction_id_fkey"
      columns: ["transaction_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id"]
    }
                  ]
                },"transactions": {
                  Row: {
                    "base_amount_minor": number,"base_currency": string,"base_interest_minor": number | null,"category_id": string | null,"client_mutation_id": string | null,"created_at": string,"created_by": string,"dedupe_hash": string,"deleted_at": string | null,"description": string,"frequency": string,"from_amount_minor": number | null,"from_wallet_id": string | null,"fx_rate": number,"fx_rate_date": string | null,"fx_rate_source": string,"id": string,"import_batch_id": string | null,"interest_minor": number | null,"is_emergency": boolean,"is_essential": boolean | null,"is_fixed": boolean | null,"kind": string,"notes": string | null,"occurred_on": string,"original_amount_minor": number,"original_currency": string,"payment_method": string | null,"principal_minor": number | null,"recurring_rule_id": string | null,"refund_of_id": string | null,"status": string,"to_amount_minor": number | null,"to_wallet_id": string | null,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_amount_minor": number,"base_currency": string,"base_interest_minor"?: number | null,"category_id"?: string | null,"client_mutation_id"?: string | null,"created_at"?: string,"created_by"?: string,"dedupe_hash": string,"deleted_at"?: string | null,"description": string,"frequency"?: string,"from_amount_minor"?: number | null,"from_wallet_id"?: string | null,"fx_rate"?: number,"fx_rate_date"?: string | null,"fx_rate_source"?: string,"id"?: string,"import_batch_id"?: string | null,"interest_minor"?: number | null,"is_emergency"?: boolean,"is_essential"?: boolean | null,"is_fixed"?: boolean | null,"kind": string,"notes"?: string | null,"occurred_on": string,"original_amount_minor": number,"original_currency": string,"payment_method"?: string | null,"principal_minor"?: number | null,"recurring_rule_id"?: string | null,"refund_of_id"?: string | null,"status"?: string,"to_amount_minor"?: number | null,"to_wallet_id"?: string | null,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "base_amount_minor"?: number,"base_currency"?: string,"base_interest_minor"?: number | null,"category_id"?: string | null,"client_mutation_id"?: string | null,"created_at"?: string,"created_by"?: string,"dedupe_hash"?: string,"deleted_at"?: string | null,"description"?: string,"frequency"?: string,"from_amount_minor"?: number | null,"from_wallet_id"?: string | null,"fx_rate"?: number,"fx_rate_date"?: string | null,"fx_rate_source"?: string,"id"?: string,"import_batch_id"?: string | null,"interest_minor"?: number | null,"is_emergency"?: boolean,"is_essential"?: boolean | null,"is_fixed"?: boolean | null,"kind"?: string,"notes"?: string | null,"occurred_on"?: string,"original_amount_minor"?: number,"original_currency"?: string,"payment_method"?: string | null,"principal_minor"?: number | null,"recurring_rule_id"?: string | null,"refund_of_id"?: string | null,"status"?: string,"to_amount_minor"?: number | null,"to_wallet_id"?: string | null,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "transactions_base_currency_fkey"
      columns: ["base_currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "transactions_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_from_wallet_id_fkey"
      columns: ["from_wallet_id"]
isOneToOne: false
      referencedRelation: "wallet_balances"
      referencedColumns: ["wallet_id"]
    },{
      foreignKeyName: "transactions_from_wallet_id_fkey"
      columns: ["from_wallet_id"]
isOneToOne: false
      referencedRelation: "wallets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_import_batch_id_fkey"
      columns: ["import_batch_id"]
isOneToOne: false
      referencedRelation: "import_batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_original_currency_fkey"
      columns: ["original_currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "transactions_recurring_rule_id_fkey"
      columns: ["recurring_rule_id"]
isOneToOne: false
      referencedRelation: "recurring_rules"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_refund_of_id_fkey"
      columns: ["refund_of_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_to_wallet_id_fkey"
      columns: ["to_wallet_id"]
isOneToOne: false
      referencedRelation: "wallet_balances"
      referencedColumns: ["wallet_id"]
    },{
      foreignKeyName: "transactions_to_wallet_id_fkey"
      columns: ["to_wallet_id"]
isOneToOne: false
      referencedRelation: "wallets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"user_activity": {
                  Row: {
                    "area": string,"day": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "area": string,"day": string,"user_id": string
                  }
                  Update: {
                    "area"?: string,"day"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"wallets": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"currency": string,"external_ref": string | null,"id": string,"institution": string | null,"interest_rate_pct": number | null,"monthly_repayment_minor": number | null,"name": string,"opening_balance_minor": number,"opening_date": string,"type": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"currency": string,"external_ref"?: string | null,"id"?: string,"institution"?: string | null,"interest_rate_pct"?: number | null,"monthly_repayment_minor"?: number | null,"name": string,"opening_balance_minor"?: number,"opening_date"?: string,"type": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"currency"?: string,"external_ref"?: string | null,"id"?: string,"institution"?: string | null,"interest_rate_pct"?: number | null,"monthly_repayment_minor"?: number | null,"name"?: string,"opening_balance_minor"?: number,"opening_date"?: string,"type"?: string,"updated_at"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "wallets_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "wallets_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspace_members": {
                  Row: {
                    "created_at": string,"role": string,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"role"?: string,"user_id": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"role"?: string,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspace_members_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspaces": {
                  Row: {
                    "base_currency": string | null,"created_at": string,"created_by": string,"id": string,"kind": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_currency"?: string | null,"created_at"?: string,"created_by": string,"id"?: string,"kind"?: string,"name": string
                  }
                  Update: {
                    "base_currency"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"kind"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspaces_base_currency_fkey"
      columns: ["base_currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    }
                  ]
                }
          }
          Views: {
            "current_consents": {
                  Row: {
                    "granted": boolean,"purpose": string,"recorded_at": string,"user_id": string,"version": string
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"wallet_balances": {
                  Row: {
                    "balance_minor": number | null,"currency": string,"is_liability": boolean | null,"type": string,"wallet_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "wallets_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "wallets_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "admin_audit_log":
{ Args: { "p_before"?: number,"p_limit"?: number,"p_prefix"?: string }; Returns: {
              "action": string,"actor": string,"actor_role": string,"details": Json,"id": number,"occurred_at": string,"target": string
            }[]
                           },
"admin_behaviour":
{ Args: { "p_country"?: string,"p_currency"?: string,"p_from": string,"p_segment"?: string,"p_to": string,"p_wallet_type"?: string }; Returns: Json
                           },
"admin_list_staff":
{ Args: Record<PropertyKey, never>; Returns: {
              "email": string,"full_name": string,"granted_at": string,"role": string,"user_id": string
            }[]
                           },
"admin_platform_overview":
{ Args: { "p_from": string,"p_to": string }; Returns: Json
                           },
"admin_set_staff_role":
{ Args: { "p_email": string,"p_role": string }; Returns: undefined
                           },
"advisor_add_note":
{ Args: { "p_body": string,"p_grant": string }; Returns: string
                           },
"advisor_list_grants":
{ Args: Record<PropertyKey, never>; Returns: {
              "expires_at": string,"full_name": string,"granted_at": string,"id": string,"message": string,"purpose": string,"scope": string
            }[]
                           },
"advisor_open_grant":
{ Args: { "p_grant": string }; Returns: {
              "expires_at": string,"full_name": string,"purpose": string,"scope": string,"user_id": string,"workspace_id": string
            }[]
                           },
"advisor_transactions":
{ Args: { "p_from": string,"p_grant": string,"p_to": string }; Returns: {
              "amount_minor": number,"category": string,"currency": string,"description": string,"kind": string,"occurred_on": string
            }[]
                           },
"check_rate_limit":
{ Args: { "p_key": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean
                           },
"complete_onboarding":
{ Args: { "payload": Json }; Returns: undefined
                           },
"grant_advisory_access":
{ Args: { "p_days": number,"p_message"?: string,"p_purpose": string,"p_scope": string }; Returns: string
                           },
"insight_fingerprint":
{ Args: { "p_today": string,"p_workspace": string }; Returns: string
                           },
"insight_rows":
{ Args: { "p_from": string,"p_to": string,"p_workspace": string }; Returns: Json
                           },
"ledger_summary":
{ Args: { "p_from": string,"p_to": string,"p_workspace": string }; Returns: {
              "base_amount_minor": number,"base_interest_minor": number,"category_id": string,"from_wallet_id": string,"is_essential": boolean,"is_fixed": boolean,"kind": string,"occurred_on": string,"payment_method": string,"to_wallet_id": string,"txn_count": number
            }[]
                           },
"log_user_event":
{ Args: { "details"?: Json,"event": string }; Returns: undefined
                           },
"my_staff_role":
{ Args: Record<PropertyKey, never>; Returns: {
              "mfa_ok": boolean,"role": string
            }[]
                           },
"rate_limit_hits":
{ Args: { "p_key": string,"p_window_seconds": number }; Returns: number
                           },
"record_activity":
{ Args: { "p_area": string }; Returns: undefined
                           },
"revoke_advisory_access":
{ Args: { "p_grant": string }; Returns: undefined
                           },
"run_due_recurring":
{ Args: { "as_of": string }; Returns: number
                           },
"run_retention":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"wallet_daily_flows":
{ Args: { "p_after": string,"p_workspace": string }; Returns: {
              "net_minor": number,"occurred_on": string,"wallet_id": string
            }[]
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
