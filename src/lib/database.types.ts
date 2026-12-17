
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "audit_log": {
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
                },"goals": {
                  Row: {
                    "contribution_frequency": string | null,"created_at": string,"currency": string,"id": string,"linked_wallet_id": string | null,"name": string,"status": string,"target_date": string | null,"target_minor": number,"type": string,"updated_at": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contribution_frequency"?: string | null,"created_at"?: string,"currency": string,"id"?: string,"linked_wallet_id"?: string | null,"name": string,"status"?: string,"target_date"?: string | null,"target_minor": number,"type": string,"updated_at"?: string,"workspace_id": string
                  }
                  Update: {
                    "contribution_frequency"?: string | null,"created_at"?: string,"currency"?: string,"id"?: string,"linked_wallet_id"?: string | null,"name"?: string,"status"?: string,"target_date"?: string | null,"target_minor"?: number,"type"?: string,"updated_at"?: string,"workspace_id"?: string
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
                },"profiles": {
                  Row: {
                    "base_currency": string | null,"budget_method": string | null,"country_code": string | null,"created_at": string,"employment_status": string | null,"full_name": string,"fy_start_month": number,"income_frequency": string | null,"income_sources": (string)[],"locale": string,"monthly_budget_minor": number | null,"onboarded_at": string | null,"report_frequency": string,"savings_target_pct": number | null,"theme": string,"time_zone": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_currency"?: string | null,"budget_method"?: string | null,"country_code"?: string | null,"created_at"?: string,"employment_status"?: string | null,"full_name"?: string,"fy_start_month"?: number,"income_frequency"?: string | null,"income_sources"?: (string)[],"locale"?: string,"monthly_budget_minor"?: number | null,"onboarded_at"?: string | null,"report_frequency"?: string,"savings_target_pct"?: number | null,"theme"?: string,"time_zone"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "base_currency"?: string | null,"budget_method"?: string | null,"country_code"?: string | null,"created_at"?: string,"employment_status"?: string | null,"full_name"?: string,"fy_start_month"?: number,"income_frequency"?: string | null,"income_sources"?: (string)[],"locale"?: string,"monthly_budget_minor"?: number | null,"onboarded_at"?: string | null,"report_frequency"?: string,"savings_target_pct"?: number | null,"theme"?: string,"time_zone"?: string,"updated_at"?: string,"user_id"?: string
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
                }
          }
          Functions: {
            "complete_onboarding":
{ Args: { "payload": Json }; Returns: undefined
                           },
"log_user_event":
{ Args: { "details"?: Json,"event": string }; Returns: undefined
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
