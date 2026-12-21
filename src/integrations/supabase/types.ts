export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      pronto_accounting_plans: {
        Row: {
          business_id: string
          created_at: string
          created_by: string
          regime: string
          template_version: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string
          created_by: string
          regime: string
          template_version: string
        }
        Update: {
          business_id?: string
          created_at?: string
          created_by?: string
          regime?: string
          template_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_accounting_plans_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_audit_events: {
        Row: {
          actor_id: string | null
          business_id: string
          created_at: string
          event: string
          id: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          business_id: string
          created_at?: string
          event: string
          id?: string
          payload?: NonNullable<Json>
        }
        Update: {
          actor_id?: string | null
          business_id?: string
          created_at?: string
          event?: string
          id?: string
          payload?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "pronto_audit_events_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_batches: {
        Row: {
          business_id: string
          expires_on: string | null
          id: string
          lot_number: string | null
          product_id: string
          qty: number
          received_at: string
          unit_cost_cents: number | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          expires_on?: string | null
          id?: string
          lot_number?: string | null
          product_id: string
          qty?: number
          received_at?: string
          unit_cost_cents?: number | null
        }
        Update: {
          business_id?: string
          expires_on?: string | null
          id?: string
          lot_number?: string | null
          product_id?: string
          qty?: number
          received_at?: string
          unit_cost_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_batches_business_id_product_id_fkey"
            columns: ["business_id", "product_id"]
            isOneToOne: false
            referencedRelation: "pronto_products"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_branches: {
        Row: {
          active: boolean
          business_id: string
          created_at: string
          id: string
          location_type: string | null
          name: string
          primary_warehouse_id: string | null
          restaurant_service: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          business_id: string
          created_at?: string
          id?: string
          location_type?: string | null
          name: string
          primary_warehouse_id?: string | null
          restaurant_service?: string
        }
        Update: {
          active?: boolean
          business_id?: string
          created_at?: string
          id?: string
          location_type?: string | null
          name?: string
          primary_warehouse_id?: string | null
          restaurant_service?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_branch_warehouse_scope"
            columns: ["business_id", "primary_warehouse_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_branches_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_business_module_preferences: {
        Row: {
          business_id: string
          enabled_modules: string[]
        }
        ComputedFields: never
        Insert: {
          business_id: string
          enabled_modules: string[]
        }
        Update: {
          business_id?: string
          enabled_modules?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "pronto_business_module_preferences_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_businesses: {
        Row: {
          address: string | null
          archived_at: string | null
          business_type: string
          created_at: string
          id: string
          name: string
          phone: string | null
          removed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          archived_at?: string | null
          business_type?: string
          created_at?: string
          id?: string
          name: string
          phone?: string | null
          removed_at?: string | null
          status?: string
        }
        Update: {
          address?: string | null
          archived_at?: string | null
          business_type?: string
          created_at?: string
          id?: string
          name?: string
          phone?: string | null
          removed_at?: string | null
          status?: string
        }
        Relationships: []
      }
      pronto_cash_difference_notes: {
        Row: {
          actor_id: string
          business_id: string
          created_at: string
          id: string
          note: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          business_id: string
          created_at?: string
          id?: string
          note: string
          session_id: string
        }
        Update: {
          actor_id?: string
          business_id?: string
          created_at?: string
          id?: string
          note?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_cash_difference_notes_business_id_session_id_fkey"
            columns: ["business_id", "session_id"]
            isOneToOne: false
            referencedRelation: "pronto_cash_sessions"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_cash_movements: {
        Row: {
          actor_id: string
          amount_cents: number
          business_id: string
          created_at: string
          direction: string
          id: string
          idempotency_key: string | null
          reason: string
          request_hash: string | null
          session_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          amount_cents: number
          business_id: string
          created_at?: string
          direction: string
          id?: string
          idempotency_key?: string | null
          reason: string
          request_hash?: string | null
          session_id: string
        }
        Update: {
          actor_id?: string
          amount_cents?: number
          business_id?: string
          created_at?: string
          direction?: string
          id?: string
          idempotency_key?: string | null
          reason?: string
          request_hash?: string | null
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_cash_movements_business_id_session_id_fkey"
            columns: ["business_id", "session_id"]
            isOneToOne: false
            referencedRelation: "pronto_cash_sessions"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_cash_policies: {
        Row: {
          blind_close: boolean
          branch_id: string
          business_id: string
          opening_required: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          blind_close?: boolean
          branch_id: string
          business_id: string
          opening_required?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          blind_close?: boolean
          branch_id?: string
          business_id?: string
          opening_required?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_cash_policies_business_id_branch_id_fkey"
            columns: ["business_id", "branch_id"]
            isOneToOne: true
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_cash_sessions: {
        Row: {
          blocked_at: string | null
          blocked_by: string | null
          blocked_reason: string | null
          branch_id: string
          business_id: string
          close_reason: string | null
          close_requested_at: string | null
          close_requested_by: string | null
          close_type: string | null
          closed_at: string | null
          closed_by: string | null
          counted_cash_cents: number | null
          device_id: string
          emergency_close_reason: string | null
          emergency_closed_by: string | null
          emergency_difference_cents: number | null
          emergency_expected_cash_cents: number | null
          expected_at_close_cents: number | null
          id: string
          opened_at: string
          opening_cash_cents: number
          operator_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          blocked_at?: string | null
          blocked_by?: string | null
          blocked_reason?: string | null
          branch_id: string
          business_id: string
          close_reason?: string | null
          close_requested_at?: string | null
          close_requested_by?: string | null
          close_type?: string | null
          closed_at?: string | null
          closed_by?: string | null
          counted_cash_cents?: number | null
          device_id: string
          emergency_close_reason?: string | null
          emergency_closed_by?: string | null
          emergency_difference_cents?: number | null
          emergency_expected_cash_cents?: number | null
          expected_at_close_cents?: number | null
          id?: string
          opened_at?: string
          opening_cash_cents?: number
          operator_id: string
          status?: string
        }
        Update: {
          blocked_at?: string | null
          blocked_by?: string | null
          blocked_reason?: string | null
          branch_id?: string
          business_id?: string
          close_reason?: string | null
          close_requested_at?: string | null
          close_requested_by?: string | null
          close_type?: string | null
          closed_at?: string | null
          closed_by?: string | null
          counted_cash_cents?: number | null
          device_id?: string
          emergency_close_reason?: string | null
          emergency_closed_by?: string | null
          emergency_difference_cents?: number | null
          emergency_expected_cash_cents?: number | null
          expected_at_close_cents?: number | null
          id?: string
          opened_at?: string
          opening_cash_cents?: number
          operator_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_cash_sessions_business_id_branch_id_fkey"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_customers: {
        Row: {
          active: boolean
          branch_id: string
          business_id: string
          created_at: string
          credit_blocked: boolean
          credit_limit_cents: number
          credit_revision: number
          id: string
          name: string
          note: string | null
          phone: string | null
          phone_normalized: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          branch_id: string
          business_id: string
          created_at?: string
          credit_blocked?: boolean
          credit_limit_cents?: number
          credit_revision?: number
          id?: string
          name: string
          note?: string | null
          phone?: string | null
          phone_normalized?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          branch_id?: string
          business_id?: string
          created_at?: string
          credit_blocked?: boolean
          credit_limit_cents?: number
          credit_revision?: number
          id?: string
          name?: string
          note?: string | null
          phone?: string | null
          phone_normalized?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_customers_business_id_branch_id_fkey"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_debt_ledger: {
        Row: {
          actor_id: string
          amount_cents: number
          balance_after_cents: number
          business_id: string
          created_at: string
          debt_id: string
          id: string
          kind: string
          reference_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          amount_cents: number
          balance_after_cents: number
          business_id: string
          created_at?: string
          debt_id: string
          id?: string
          kind: string
          reference_id?: string | null
        }
        Update: {
          actor_id?: string
          amount_cents?: number
          balance_after_cents?: number
          business_id?: string
          created_at?: string
          debt_id?: string
          id?: string
          kind?: string
          reference_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_debt_ledger_business_id_debt_id_fkey"
            columns: ["business_id", "debt_id"]
            isOneToOne: false
            referencedRelation: "pronto_debts"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_debt_ledger_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_debt_payments: {
        Row: {
          amount_cents: number
          balance_after_cents: number | null
          business_id: string
          created_at: string
          debt_id: string
          id: string
          idempotency_key: string | null
          manual_confirmed: boolean
          method: string
          operator_id: string
          reference: string | null
          request_hash: string | null
          session_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          balance_after_cents?: number | null
          business_id: string
          created_at?: string
          debt_id: string
          id?: string
          idempotency_key?: string | null
          manual_confirmed?: boolean
          method: string
          operator_id: string
          reference?: string | null
          request_hash?: string | null
          session_id: string
        }
        Update: {
          amount_cents?: number
          balance_after_cents?: number | null
          business_id?: string
          created_at?: string
          debt_id?: string
          id?: string
          idempotency_key?: string | null
          manual_confirmed?: boolean
          method?: string
          operator_id?: string
          reference?: string | null
          request_hash?: string | null
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_debt_payments_business_id_debt_id_fkey"
            columns: ["business_id", "debt_id"]
            isOneToOne: false
            referencedRelation: "pronto_debts"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_debt_payments_business_id_session_id_fkey"
            columns: ["business_id", "session_id"]
            isOneToOne: false
            referencedRelation: "pronto_cash_sessions"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_debts: {
        Row: {
          balance_cents: number
          branch_id: string | null
          business_id: string
          created_at: string
          customer_id: string
          due_on: string
          id: string
          original_cents: number
          sale_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          balance_cents: number
          branch_id?: string | null
          business_id: string
          created_at?: string
          customer_id: string
          due_on: string
          id?: string
          original_cents: number
          sale_id: string
          status?: string
        }
        Update: {
          balance_cents?: number
          branch_id?: string | null
          business_id?: string
          created_at?: string
          customer_id?: string
          due_on?: string
          id?: string
          original_cents?: number
          sale_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_debts_business_id_customer_id_fkey"
            columns: ["business_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "pronto_customers"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_debts_business_id_sale_id_fkey"
            columns: ["business_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "pronto_sales"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_document_settings: {
        Row: {
          address: string
          app_branding_enabled: boolean
          business_id: string
          display_name: string
          email: string
          footer_note: string
          logo_path: string
          nuit: string
          phone: string
          primary_color: string
          secondary_color: string
          template: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          app_branding_enabled?: boolean
          business_id: string
          display_name?: string
          email?: string
          footer_note?: string
          logo_path?: string
          nuit?: string
          phone?: string
          primary_color?: string
          secondary_color?: string
          template?: string
          updated_at?: string
        }
        Update: {
          address?: string
          app_branding_enabled?: boolean
          business_id?: string
          display_name?: string
          email?: string
          footer_note?: string
          logo_path?: string
          nuit?: string
          phone?: string
          primary_color?: string
          secondary_color?: string
          template?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_document_settings_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_expense_schedules: {
        Row: {
          active: boolean
          amount_cents: number
          branch_id: string
          business_id: string
          category: string
          created_at: string
          created_by: string | null
          id: string
          label: string
          next_due_on: string
          repeat_months: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount_cents: number
          branch_id: string
          business_id: string
          category?: string
          created_at?: string
          created_by?: string | null
          id?: string
          label: string
          next_due_on: string
          repeat_months: number
        }
        Update: {
          active?: boolean
          amount_cents?: number
          branch_id?: string
          business_id?: string
          category?: string
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string
          next_due_on?: string
          repeat_months?: number
        }
        Relationships: [
          {
            foreignKeyName: "pronto_expense_schedules_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_expense_schedules_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_8"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_expenses: {
        Row: {
          amount_cents: number
          branch_id: string
          business_id: string
          category: string
          created_at: string
          deductible_vat_cents: number | null
          document_number: string | null
          id: string
          idempotency_key: string | null
          label: string
          method: string
          net_amount_cents: number | null
          operator_id: string | null
          reference: string | null
          request_hash: string | null
          reversal_reason: string | null
          reversed_at: string | null
          session_id: string | null
          supplier_nuit: string | null
          vat_amount_cents: number | null
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          branch_id: string
          business_id: string
          category?: string
          created_at?: string
          deductible_vat_cents?: number | null
          document_number?: string | null
          id?: string
          idempotency_key?: string | null
          label: string
          method?: string
          net_amount_cents?: number | null
          operator_id?: string | null
          reference?: string | null
          request_hash?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          session_id?: string | null
          supplier_nuit?: string | null
          vat_amount_cents?: number | null
        }
        Update: {
          amount_cents?: number
          branch_id?: string
          business_id?: string
          category?: string
          created_at?: string
          deductible_vat_cents?: number | null
          document_number?: string | null
          id?: string
          idempotency_key?: string | null
          label?: string
          method?: string
          net_amount_cents?: number | null
          operator_id?: string | null
          reference?: string | null
          request_hash?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          session_id?: string | null
          supplier_nuit?: string | null
          vat_amount_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_expenses_business_id_branch_id_fkey"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_expenses_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "pronto_cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_9"
            columns: ["business_id", "session_id"]
            isOneToOne: false
            referencedRelation: "pronto_cash_sessions"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_fiscal_category_rules: {
        Row: {
          business_id: string
          category: string
          exemption_reason: string | null
          id: string
          rate_bps: number
          treatment: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          category: string
          exemption_reason?: string | null
          id?: string
          rate_bps?: number
          treatment: string
          updated_at?: string
        }
        Update: {
          business_id?: string
          category?: string
          exemption_reason?: string | null
          id?: string
          rate_bps?: number
          treatment?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_fiscal_category_rules_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_fiscal_documents: {
        Row: {
          branch_id: string | null
          business_id: string
          correction_reason: string | null
          created_at: string
          created_by: string
          document_date: string
          document_number: string
          document_type: string
          file_path: string | null
          id: string
          original_document_id: string | null
          related_sale_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          business_id: string
          correction_reason?: string | null
          created_at?: string
          created_by: string
          document_date: string
          document_number: string
          document_type: string
          file_path?: string | null
          id?: string
          original_document_id?: string | null
          related_sale_id?: string | null
          status?: string
        }
        Update: {
          branch_id?: string | null
          business_id?: string
          correction_reason?: string | null
          created_at?: string
          created_by?: string
          document_date?: string
          document_number?: string
          document_type?: string
          file_path?: string | null
          id?: string
          original_document_id?: string | null
          related_sale_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_fiscal_documents_business_id_branch_id_fkey"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_fiscal_documents_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_fiscal_documents_business_id_related_sale_id_fkey"
            columns: ["business_id", "related_sale_id"]
            isOneToOne: false
            referencedRelation: "pronto_sales"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_fiscal_documents_original_document_id_fkey"
            columns: ["original_document_id"]
            isOneToOne: false
            referencedRelation: "pronto_fiscal_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_fiscal_reference_original_same_business"
            columns: ["business_id", "original_document_id"]
            isOneToOne: false
            referencedRelation: "pronto_fiscal_documents"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_10"
            columns: ["business_id", "original_document_id"]
            isOneToOne: false
            referencedRelation: "pronto_fiscal_documents"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_fiscal_export_history: {
        Row: {
          actor_id: string
          business_id: string
          byte_length: number | null
          file_format: string
          filename: string
          hash_scope: string
          id: string
          period_from: string
          period_to: string
          recorded_at: string
          report_kind: string
          request_id: string
          sha256: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          business_id: string
          byte_length?: number | null
          file_format: string
          filename: string
          hash_scope: string
          id?: string
          period_from: string
          period_to: string
          recorded_at?: string
          report_kind: string
          request_id: string
          sha256: string
        }
        Update: {
          actor_id?: string
          business_id?: string
          byte_length?: number | null
          file_format?: string
          filename?: string
          hash_scope?: string
          id?: string
          period_from?: string
          period_to?: string
          recorded_at?: string
          report_kind?: string
          request_id?: string
          sha256?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_fiscal_export_history_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_fiscal_rule_history: {
        Row: {
          action: string
          actor_id: string | null
          after_state: Json | null
          before_state: Json | null
          business_id: string
          changed_at: string
          id: string
          record_key: string
          scope: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          after_state?: Json | null
          before_state?: Json | null
          business_id: string
          changed_at?: string
          id?: string
          record_key: string
          scope: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          after_state?: Json | null
          before_state?: Json | null
          business_id?: string
          changed_at?: string
          id?: string
          record_key?: string
          scope?: string
        }
        Relationships: []
      }
      pronto_fiscal_sale_identity: {
        Row: {
          business_id: string
          customer_address: string
          customer_name: string
          customer_nuit: string
          sale_id: string
          state_payment_nib: string | null
          state_purchase: boolean
          updated_at: string
          updated_by: string
          zero_tax_reason: string | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          customer_address: string
          customer_name: string
          customer_nuit: string
          sale_id: string
          state_payment_nib?: string | null
          state_purchase?: boolean
          updated_at?: string
          updated_by: string
          zero_tax_reason?: string | null
        }
        Update: {
          business_id?: string
          customer_address?: string
          customer_name?: string
          customer_nuit?: string
          sale_id?: string
          state_payment_nib?: string | null
          state_purchase?: boolean
          updated_at?: string
          updated_by?: string
          zero_tax_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_fiscal_sale_identity_business_id_sale_id_fkey"
            columns: ["business_id", "sale_id"]
            isOneToOne: true
            referencedRelation: "pronto_sales"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_fiscal_series: {
        Row: {
          branch_id: string | null
          business_id: string
          closed_at: string | null
          created_at: string
          created_by: string
          document_type: string
          fiscal_year: number
          id: string
          last_number: number
          series_code: string
          status: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          business_id: string
          closed_at?: string | null
          created_at?: string
          created_by: string
          document_type: string
          fiscal_year: number
          id?: string
          last_number?: number
          series_code: string
          status?: string
        }
        Update: {
          branch_id?: string | null
          business_id?: string
          closed_at?: string | null
          created_at?: string
          created_by?: string
          document_type?: string
          fiscal_year?: number
          id?: string
          last_number?: number
          series_code?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_fiscal_series_business_id_branch_id_fkey"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_fiscal_series_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_fiscal_settings: {
        Row: {
          business_id: string
          default_rate_bps: number
          effective_from: string
          prices_include_vat: boolean
          tax_regime: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          default_rate_bps?: number
          effective_from?: string
          prices_include_vat?: boolean
          tax_regime?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          business_id?: string
          default_rate_bps?: number
          effective_from?: string
          prices_include_vat?: boolean
          tax_regime?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_fiscal_settings_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_gl_accounts: {
        Row: {
          active: boolean
          business_id: string
          code: string
          created_at: string
          name: string
          official: boolean
          parent_code: string | null
          postable: boolean
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          business_id: string
          code: string
          created_at?: string
          name: string
          official: boolean
          parent_code?: never
          postable: boolean
        }
        Update: {
          active?: boolean
          business_id?: string
          code?: string
          created_at?: string
          name?: string
          official?: boolean
          parent_code?: never
          postable?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "pronto_gl_accounts_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_accounting_plans"
            referencedColumns: ["business_id"]
          },
          {
            foreignKeyName: "pronto_gl_accounts_business_id_parent_code_fkey"
            columns: ["business_id", "parent_code"]
            isOneToOne: false
            referencedRelation: "pronto_gl_accounts"
            referencedColumns: ["business_id", "code"]
          },
        ]
      }
      pronto_gl_entries: {
        Row: {
          branch_id: string | null
          business_id: string
          credit_cents: number
          debit_cents: number
          description: string
          entry_date: string
          id: string
          line_count: number
          posted_at: string
          posted_by: string
          source_document_id: string | null
          source_evidence: NonNullable<Json>
          source_kind: string
          source_record_id: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          business_id: string
          credit_cents: number
          debit_cents: number
          description: string
          entry_date: string
          id?: string
          line_count: number
          posted_at?: string
          posted_by: string
          source_document_id?: string | null
          source_evidence?: NonNullable<Json>
          source_kind?: string
          source_record_id?: string | null
        }
        Update: {
          branch_id?: string | null
          business_id?: string
          credit_cents?: number
          debit_cents?: number
          description?: string
          entry_date?: string
          id?: string
          line_count?: number
          posted_at?: string
          posted_by?: string
          source_document_id?: string | null
          source_evidence?: NonNullable<Json>
          source_kind?: string
          source_record_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_gl_entries_business_id_branch_id_fkey"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_gl_entries_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_accounting_plans"
            referencedColumns: ["business_id"]
          },
          {
            foreignKeyName: "pronto_gl_entries_business_id_source_document_id_fkey"
            columns: ["business_id", "source_document_id"]
            isOneToOne: true
            referencedRelation: "pronto_issued_fiscal_documents"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_gl_lines: {
        Row: {
          account_code: string
          business_id: string
          credit_cents: number
          debit_cents: number
          entry_id: string
          line_no: number
          line_role: string
        }
        ComputedFields: never
        Insert: {
          account_code: string
          business_id: string
          credit_cents?: number
          debit_cents?: number
          entry_id: string
          line_no: number
          line_role: string
        }
        Update: {
          account_code?: string
          business_id?: string
          credit_cents?: number
          debit_cents?: number
          entry_id?: string
          line_no?: number
          line_role?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_gl_lines_business_id_account_code_fkey"
            columns: ["business_id", "account_code"]
            isOneToOne: false
            referencedRelation: "pronto_gl_accounts"
            referencedColumns: ["business_id", "code"]
          },
          {
            foreignKeyName: "pronto_gl_lines_business_id_entry_id_fkey"
            columns: ["business_id", "entry_id"]
            isOneToOne: false
            referencedRelation: "pronto_gl_entries"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_gl_posting_config: {
        Row: {
          bank_code: string
          business_id: string
          cash_code: string
          emola_code: string
          enabled: boolean
          mpesa_code: string
          revenue_code: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          bank_code: string
          business_id: string
          cash_code: string
          emola_code: string
          enabled?: boolean
          mpesa_code: string
          revenue_code: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          bank_code?: string
          business_id?: string
          cash_code?: string
          emola_code?: string
          enabled?: boolean
          mpesa_code?: string
          revenue_code?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_gl_posting_config_business_id_bank_code_fkey"
            columns: ["business_id", "bank_code"]
            isOneToOne: false
            referencedRelation: "pronto_gl_accounts"
            referencedColumns: ["business_id", "code"]
          },
          {
            foreignKeyName: "pronto_gl_posting_config_business_id_cash_code_fkey"
            columns: ["business_id", "cash_code"]
            isOneToOne: false
            referencedRelation: "pronto_gl_accounts"
            referencedColumns: ["business_id", "code"]
          },
          {
            foreignKeyName: "pronto_gl_posting_config_business_id_emola_code_fkey"
            columns: ["business_id", "emola_code"]
            isOneToOne: false
            referencedRelation: "pronto_gl_accounts"
            referencedColumns: ["business_id", "code"]
          },
          {
            foreignKeyName: "pronto_gl_posting_config_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "pronto_accounting_plans"
            referencedColumns: ["business_id"]
          },
          {
            foreignKeyName: "pronto_gl_posting_config_business_id_mpesa_code_fkey"
            columns: ["business_id", "mpesa_code"]
            isOneToOne: false
            referencedRelation: "pronto_gl_accounts"
            referencedColumns: ["business_id", "code"]
          },
          {
            foreignKeyName: "pronto_gl_posting_config_business_id_revenue_code_fkey"
            columns: ["business_id", "revenue_code"]
            isOneToOne: false
            referencedRelation: "pronto_gl_accounts"
            referencedColumns: ["business_id", "code"]
          },
        ]
      }
      pronto_gl_vat_periods: {
        Row: {
          business_id: string
          closed_at: string
          closed_by: string
          closing_entry_id: string
          credit_cents: number
          id: string
          month: string
          payable_cents: number
          prior_credit_cents: number
          prior_filing_reference: string | null
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          business_id: string
          closed_at?: string
          closed_by: string
          closing_entry_id: string
          credit_cents: number
          id?: string
          month: string
          payable_cents: number
          prior_credit_cents: number
          prior_filing_reference?: string | null
          snapshot: NonNullable<Json>
        }
        Update: {
          business_id?: string
          closed_at?: string
          closed_by?: string
          closing_entry_id?: string
          credit_cents?: number
          id?: string
          month?: string
          payable_cents?: number
          prior_credit_cents?: number
          prior_filing_reference?: string | null
          snapshot?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "pronto_gl_vat_periods_business_id_closing_entry_id_fkey"
            columns: ["business_id", "closing_entry_id"]
            isOneToOne: true
            referencedRelation: "pronto_gl_entries"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_gl_vat_periods_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_accounting_plans"
            referencedColumns: ["business_id"]
          },
        ]
      }
      pronto_header_announcements: {
        Row: {
          business_id: string | null
          message: string
          scope_key: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          business_id?: string | null
          message?: string
          scope_key: string
          updated_at?: string
          updated_by?: string
        }
        Update: {
          business_id?: string | null
          message?: string
          scope_key?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_header_announcements_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_held_sales: {
        Row: {
          branch_id: string
          business_id: string
          cart: NonNullable<Json>
          created_at: string
          customer_id: string | null
          id: string
          operator_id: string
          payment_draft: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          business_id: string
          cart: NonNullable<Json>
          created_at?: string
          customer_id?: string | null
          id?: string
          operator_id: string
          payment_draft?: NonNullable<Json>
        }
        Update: {
          branch_id?: string
          business_id?: string
          cart?: NonNullable<Json>
          created_at?: string
          customer_id?: string | null
          id?: string
          operator_id?: string
          payment_draft?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "pronto_held_sales_business_id_branch_id_fkey"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_held_sales_business_id_customer_id_fkey"
            columns: ["business_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "pronto_customers"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_hr_payroll: {
        Row: {
          absence_cents: number
          absences: NonNullable<Json>
          base_cents: number
          bonus_cents: number
          bonus_note: string
          business_id: string
          changed_at: string
          changed_by: string
          deduction_cents: number
          deduction_note: string
          finalized: boolean
          id: string
          month: string
          net_cents: number
          revision: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          absence_cents?: number
          absences?: NonNullable<Json>
          base_cents: number
          bonus_cents?: number
          bonus_note?: string
          business_id: string
          changed_at?: string
          changed_by?: string
          deduction_cents?: number
          deduction_note?: string
          finalized?: boolean
          id?: string
          month: string
          net_cents?: number
          revision?: number
          user_id: string
        }
        Update: {
          absence_cents?: number
          absences?: NonNullable<Json>
          base_cents?: number
          bonus_cents?: number
          bonus_note?: string
          business_id?: string
          changed_at?: string
          changed_by?: string
          deduction_cents?: number
          deduction_note?: string
          finalized?: boolean
          id?: string
          month?: string
          net_cents?: number
          revision?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_hr_payroll_business_id_month_fkey"
            columns: ["business_id", "month"]
            isOneToOne: false
            referencedRelation: "pronto_hr_payroll_periods"
            referencedColumns: ["business_id", "month"]
          },
        ]
      }
      pronto_hr_payroll_delegates: {
        Row: {
          business_id: string
          enabled: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          enabled?: boolean
          user_id: string
        }
        Update: {
          business_id?: string
          enabled?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_hr_payroll_delegates_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_hr_payroll_periods: {
        Row: {
          business_id: string
          month: string
          release_date: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          month: string
          release_date: string
        }
        Update: {
          business_id?: string
          month?: string
          release_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_hr_payroll_periods_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_hr_requests: {
        Row: {
          business_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string
          end_date: string
          id: string
          kind: string
          reason: string
          requester_id: string
          start_date: string
          status: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string
          end_date: string
          id?: string
          kind: string
          reason: string
          requester_id?: string
          start_date: string
          status?: string
        }
        Update: {
          business_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string
          end_date?: string
          id?: string
          kind?: string
          reason?: string
          requester_id?: string
          start_date?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_hr_requests_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_hr_salary_payments: {
        Row: {
          amount_cents: number
          business_id: string
          id: string
          method: string
          payroll_id: string
          recorded_at: string
          reference: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          business_id: string
          id?: string
          method: string
          payroll_id: string
          recorded_at?: string
          reference: string
          request_id: string
        }
        Update: {
          amount_cents?: number
          business_id?: string
          id?: string
          method?: string
          payroll_id?: string
          recorded_at?: string
          reference?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_hr_salary_payments_payroll_id_fkey"
            columns: ["payroll_id"]
            isOneToOne: false
            referencedRelation: "pronto_hr_payroll"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_hr_salary_payments_payroll_id_fkey"
            columns: ["payroll_id"]
            isOneToOne: false
            referencedRelation: "pronto_hr_salary_balances"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_hr_settings: {
        Row: {
          business_id: string
          enabled: boolean
        }
        ComputedFields: never
        Insert: {
          business_id: string
          enabled?: boolean
        }
        Update: {
          business_id?: string
          enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "pronto_hr_settings_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_issued_fiscal_documents: {
        Row: {
          branch_id: string | null
          business_id: string
          correction_reason: string | null
          currency: string
          customer_snapshot: NonNullable<Json>
          document_date: string
          document_number: string | null
          document_type: string
          id: string
          idempotency_key: string
          issued_at: string
          issued_by: string
          lines_snapshot: NonNullable<Json>
          net_cents: number
          original_document_id: string | null
          payment_id: string | null
          payment_snapshot: NonNullable<Json>
          related_sale_id: string | null
          seller_snapshot: NonNullable<Json>
          sequence_number: number
          series_code: string
          series_id: string
          total_cents: number
          vat_cents: number
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          business_id: string
          correction_reason?: string | null
          currency?: string
          customer_snapshot: NonNullable<Json>
          document_date: string
          document_number?: never
          document_type: string
          id?: string
          idempotency_key: string
          issued_at?: string
          issued_by: string
          lines_snapshot: NonNullable<Json>
          net_cents: number
          original_document_id?: string | null
          payment_id?: string | null
          payment_snapshot?: NonNullable<Json>
          related_sale_id?: string | null
          seller_snapshot: NonNullable<Json>
          sequence_number: number
          series_code: string
          series_id: string
          total_cents: number
          vat_cents: number
        }
        Update: {
          branch_id?: string | null
          business_id?: string
          correction_reason?: string | null
          currency?: string
          customer_snapshot?: NonNullable<Json>
          document_date?: string
          document_number?: never
          document_type?: string
          id?: string
          idempotency_key?: string
          issued_at?: string
          issued_by?: string
          lines_snapshot?: NonNullable<Json>
          net_cents?: number
          original_document_id?: string | null
          payment_id?: string | null
          payment_snapshot?: NonNullable<Json>
          related_sale_id?: string | null
          seller_snapshot?: NonNullable<Json>
          sequence_number?: number
          series_code?: string
          series_id?: string
          total_cents?: number
          vat_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "pronto_issued_fiscal_document_business_id_original_documen_fkey"
            columns: ["business_id", "original_document_id"]
            isOneToOne: false
            referencedRelation: "pronto_issued_fiscal_documents"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_issued_fiscal_documents_business_id_branch_id_fkey"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_issued_fiscal_documents_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_issued_fiscal_documents_business_id_related_sale_id_fkey"
            columns: ["business_id", "related_sale_id"]
            isOneToOne: false
            referencedRelation: "pronto_sales"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_issued_fiscal_documents_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "pronto_debt_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_issued_fiscal_documents_series_id_fkey"
            columns: ["series_id"]
            isOneToOne: false
            referencedRelation: "pronto_fiscal_series"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_11"
            columns: ["business_id", "payment_id"]
            isOneToOne: false
            referencedRelation: "pronto_debt_payments"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_12"
            columns: ["business_id", "series_id"]
            isOneToOne: false
            referencedRelation: "pronto_fiscal_series"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_medicine_details: {
        Row: {
          active_ingredient: string
          business_id: string
          created_at: string
          dosage_form: string
          manufacturer: string
          presentation: string
          product_id: string
          requires_prescription: boolean
          strength: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_ingredient: string
          business_id: string
          created_at?: string
          dosage_form: string
          manufacturer?: string
          presentation: string
          product_id: string
          requires_prescription?: boolean
          strength: string
          updated_at?: string
        }
        Update: {
          active_ingredient?: string
          business_id?: string
          created_at?: string
          dosage_form?: string
          manufacturer?: string
          presentation?: string
          product_id?: string
          requires_prescription?: boolean
          strength?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_medicine_details_business_id_product_id_fkey"
            columns: ["business_id", "product_id"]
            isOneToOne: true
            referencedRelation: "pronto_products"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_memberships: {
        Row: {
          active: boolean
          allowed_branch_ids: string[] | null
          business_id: string
          created_at: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          allowed_branch_ids?: string[] | null
          business_id: string
          created_at?: string
          role: string
          user_id: string
        }
        Update: {
          active?: boolean
          allowed_branch_ids?: string[] | null
          business_id?: string
          created_at?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_memberships_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_payment_allocations: {
        Row: {
          amount_cents: number
          business_id: string
          confirmed_by: string | null
          created_at: string
          id: string
          method: string
          reference: string | null
          sale_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          business_id: string
          confirmed_by?: string | null
          created_at?: string
          id?: string
          method: string
          reference?: string | null
          sale_id: string
        }
        Update: {
          amount_cents?: number
          business_id?: string
          confirmed_by?: string | null
          created_at?: string
          id?: string
          method?: string
          reference?: string | null
          sale_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_payment_allocations_business_id_sale_id_fkey"
            columns: ["business_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "pronto_sales"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_personal_profiles: {
        Row: {
          address: string
          avatar: string
          family1_name: string
          family1_phone: string
          family1_relationship: string
          family2_name: string
          family2_phone: string
          family2_relationship: string
          phone: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          avatar?: string
          family1_name?: string
          family1_phone?: string
          family1_relationship?: string
          family2_name?: string
          family2_phone?: string
          family2_relationship?: string
          phone?: string
          user_id?: string
        }
        Update: {
          address?: string
          avatar?: string
          family1_name?: string
          family1_phone?: string
          family1_relationship?: string
          family2_name?: string
          family2_phone?: string
          family2_relationship?: string
          phone?: string
          user_id?: string
        }
        Relationships: []
      }
      pronto_pgc_templates: {
        Row: {
          code: string
          name: string
          parent_code: string | null
          postable: boolean
          source_kind: string
          template_version: string
        }
        ComputedFields: never
        Insert: {
          code: string
          name: string
          parent_code?: never
          postable?: boolean
          source_kind?: string
          template_version: string
        }
        Update: {
          code?: string
          name?: string
          parent_code?: never
          postable?: boolean
          source_kind?: string
          template_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_pgc_templates_template_version_parent_code_fkey"
            columns: ["template_version", "parent_code"]
            isOneToOne: false
            referencedRelation: "pronto_pgc_templates"
            referencedColumns: ["template_version", "code"]
          },
        ]
      }
      pronto_pharmacy_dispensations: {
        Row: {
          approved_by: string
          batch_id: string
          business_id: string
          dispensed_at: string
          id: string
          movement_id: string
          prescription_reference: string
          product_id: string
          qty: number
          sale_id: string
        }
        ComputedFields: never
        Insert: {
          approved_by: string
          batch_id: string
          business_id: string
          dispensed_at?: string
          id?: string
          movement_id: string
          prescription_reference: string
          product_id: string
          qty: number
          sale_id: string
        }
        Update: {
          approved_by?: string
          batch_id?: string
          business_id?: string
          dispensed_at?: string
          id?: string
          movement_id?: string
          prescription_reference?: string
          product_id?: string
          qty?: number
          sale_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_pharmacy_dispensations_business_id_batch_id_fkey"
            columns: ["business_id", "batch_id"]
            isOneToOne: false
            referencedRelation: "pronto_batches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_pharmacy_dispensations_business_id_product_id_fkey"
            columns: ["business_id", "product_id"]
            isOneToOne: false
            referencedRelation: "pronto_products"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_pharmacy_dispensations_business_id_sale_id_fkey"
            columns: ["business_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "pronto_sales"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_pharmacy_dispensations_movement_id_fkey"
            columns: ["movement_id"]
            isOneToOne: true
            referencedRelation: "pronto_stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_13"
            columns: ["business_id", "movement_id"]
            isOneToOne: false
            referencedRelation: "pronto_stock_movements"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_pharmacy_lot_holds: {
        Row: {
          active: boolean
          batch_id: string
          business_id: string
          held_at: string
          held_by: string
          hold_reason: string
          release_reason: string | null
          released_at: string | null
          released_by: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          batch_id: string
          business_id: string
          held_at?: string
          held_by: string
          hold_reason: string
          release_reason?: string | null
          released_at?: string | null
          released_by?: string | null
        }
        Update: {
          active?: boolean
          batch_id?: string
          business_id?: string
          held_at?: string
          held_by?: string
          hold_reason?: string
          release_reason?: string | null
          released_at?: string | null
          released_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_pharmacy_lot_holds_business_id_batch_id_fkey"
            columns: ["business_id", "batch_id"]
            isOneToOne: true
            referencedRelation: "pronto_batches"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_pharmacy_professionals: {
        Row: {
          active: boolean
          business_id: string
          license_reference: string
          user_id: string
          valid_until: string
          verified_at: string
          verified_by: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          business_id: string
          license_reference: string
          user_id: string
          valid_until: string
          verified_at?: string
          verified_by: string
        }
        Update: {
          active?: boolean
          business_id?: string
          license_reference?: string
          user_id?: string
          valid_until?: string
          verified_at?: string
          verified_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_pharmacy_professionals_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_pharmacy_professionals_business_id_user_id_fkey"
            columns: ["business_id", "user_id"]
            isOneToOne: true
            referencedRelation: "pronto_memberships"
            referencedColumns: ["business_id", "user_id"]
          },
        ]
      }
      pronto_pharmacy_sale_reviews: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          business_id: string
          expires_at: string
          id: string
          prescription_reference: string | null
          product_id: string
          quantity: number
          requested_at: string
          requested_by: string
          sale_key: string
          used_sale_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id: string
          business_id: string
          expires_at?: string
          id?: string
          prescription_reference?: string | null
          product_id: string
          quantity: number
          requested_at?: string
          requested_by: string
          sale_key: string
          used_sale_id?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id?: string
          business_id?: string
          expires_at?: string
          id?: string
          prescription_reference?: string | null
          product_id?: string
          quantity?: number
          requested_at?: string
          requested_by?: string
          sale_key?: string
          used_sale_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_pharmacy_sale_reviews_business_id_branch_id_fkey"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_pharmacy_sale_reviews_business_id_product_id_fkey"
            columns: ["business_id", "product_id"]
            isOneToOne: false
            referencedRelation: "pronto_products"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_pharmacy_sale_reviews_business_id_used_sale_id_fkey"
            columns: ["business_id", "used_sale_id"]
            isOneToOne: false
            referencedRelation: "pronto_sales"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_plans: {
        Row: {
          active: boolean
          duration_days: number
          id: string
          name: string
          price_cents: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          duration_days: number
          id?: string
          name: string
          price_cents: number
        }
        Update: {
          active?: boolean
          duration_days?: number
          id?: string
          name?: string
          price_cents?: number
        }
        Relationships: []
      }
      pronto_product_code_counters: {
        Row: {
          branch_id: string
          last_number: number
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          last_number?: number
        }
        Update: {
          branch_id?: string
          last_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "pronto_product_code_counters_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: true
            referencedRelation: "pronto_branches"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_product_imports: {
        Row: {
          actor_id: string
          branch_id: string
          business_id: string
          created_at: string
          id: string
          idempotency_key: string
          request_hash: string
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          branch_id: string
          business_id: string
          created_at?: string
          id?: string
          idempotency_key: string
          request_hash: string
          result: NonNullable<Json>
        }
        Update: {
          actor_id?: string
          branch_id?: string
          business_id?: string
          created_at?: string
          id?: string
          idempotency_key?: string
          request_hash?: string
          result?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "pronto_product_imports_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_product_imports_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_14"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_products: {
        Row: {
          active: boolean
          allow_fractional: boolean
          branch_id: string
          business_id: string
          category: string
          code: string
          created_at: string
          fiscal_exemption_reason: string | null
          fiscal_rate_bps: number | null
          fiscal_treatment: string | null
          id: string
          min_stock: number
          name: string
          photo_path: string | null
          price_cents: number
          revision: number
          stock: number
          unit: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          allow_fractional?: boolean
          branch_id: string
          business_id: string
          category?: string
          code: string
          created_at?: string
          fiscal_exemption_reason?: string | null
          fiscal_rate_bps?: number | null
          fiscal_treatment?: string | null
          id?: string
          min_stock?: number
          name: string
          photo_path?: string | null
          price_cents: number
          revision?: number
          stock?: number
          unit?: string
        }
        Update: {
          active?: boolean
          allow_fractional?: boolean
          branch_id?: string
          business_id?: string
          category?: string
          code?: string
          created_at?: string
          fiscal_exemption_reason?: string | null
          fiscal_rate_bps?: number | null
          fiscal_treatment?: string | null
          id?: string
          min_stock?: number
          name?: string
          photo_path?: string | null
          price_cents?: number
          revision?: number
          stock?: number
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_products_business_id_branch_id_fkey"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_profiles: {
        Row: {
          created_at: string
          display_name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pronto_purchase_payments: {
        Row: {
          actor_id: string
          amount_cents: number
          business_id: string
          created_at: string
          id: string
          idempotency_key: string
          method: string
          purchase_id: string
          reference: string | null
          request_hash: string
          session_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          amount_cents: number
          business_id: string
          created_at?: string
          id?: string
          idempotency_key: string
          method: string
          purchase_id: string
          reference?: string | null
          request_hash: string
          session_id?: string | null
        }
        Update: {
          actor_id?: string
          amount_cents?: number
          business_id?: string
          created_at?: string
          id?: string
          idempotency_key?: string
          method?: string
          purchase_id?: string
          reference?: string | null
          request_hash?: string
          session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_purchase_payments_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_purchase_payments_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "pronto_purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_purchase_payments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "pronto_cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_15"
            columns: ["business_id", "purchase_id"]
            isOneToOne: false
            referencedRelation: "pronto_purchases"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_16"
            columns: ["business_id", "session_id"]
            isOneToOne: false
            referencedRelation: "pronto_cash_sessions"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_purchases: {
        Row: {
          balance_cents: number
          branch_id: string
          business_id: string
          created_at: string
          created_by: string | null
          deductible_vat_cents: number | null
          document_number: string | null
          due_on: string | null
          id: string
          idempotency_key: string | null
          invoice_ref: string | null
          items: NonNullable<Json>
          net_amount_cents: number | null
          request_hash: string | null
          supplier: string | null
          supplier_id: string | null
          supplier_nuit: string | null
          total_cents: number
          vat_amount_cents: number | null
        }
        ComputedFields: never
        Insert: {
          balance_cents?: number
          branch_id: string
          business_id: string
          created_at?: string
          created_by?: string | null
          deductible_vat_cents?: number | null
          document_number?: string | null
          due_on?: string | null
          id?: string
          idempotency_key?: string | null
          invoice_ref?: string | null
          items: NonNullable<Json>
          net_amount_cents?: number | null
          request_hash?: string | null
          supplier?: string | null
          supplier_id?: string | null
          supplier_nuit?: string | null
          total_cents: number
          vat_amount_cents?: number | null
        }
        Update: {
          balance_cents?: number
          branch_id?: string
          business_id?: string
          created_at?: string
          created_by?: string | null
          deductible_vat_cents?: number | null
          document_number?: string | null
          due_on?: string | null
          id?: string
          idempotency_key?: string | null
          invoice_ref?: string | null
          items?: NonNullable<Json>
          net_amount_cents?: number | null
          request_hash?: string | null
          supplier?: string | null
          supplier_id?: string | null
          supplier_nuit?: string | null
          total_cents?: number
          vat_amount_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_purchases_business_id_branch_id_fkey"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_purchases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "pronto_suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_17"
            columns: ["business_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "pronto_suppliers"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_refunds: {
        Row: {
          actor_id: string
          business_id: string
          created_at: string
          id: string
          reason: string
          sale_id: string
          total_cents: number
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          business_id: string
          created_at?: string
          id?: string
          reason: string
          sale_id: string
          total_cents: number
        }
        Update: {
          actor_id?: string
          business_id?: string
          created_at?: string
          id?: string
          reason?: string
          sale_id?: string
          total_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "pronto_refunds_business_id_sale_id_fkey"
            columns: ["business_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "pronto_sales"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_return_headers: {
        Row: {
          actor_id: string
          amount_cents: number
          branch_id: string
          business_id: string
          created_at: string
          fiscal_snapshot: Json | null
          id: string
          idempotency_key: string
          manually_confirmed: boolean
          method: string
          net_amount_cents: number | null
          reason: string
          reference: string | null
          request_hash: string
          sale_id: string
          session_id: string | null
          vat_amount_cents: number | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          amount_cents: number
          branch_id: string
          business_id: string
          created_at?: string
          fiscal_snapshot?: Json | null
          id?: string
          idempotency_key: string
          manually_confirmed?: boolean
          method: string
          net_amount_cents?: number | null
          reason: string
          reference?: string | null
          request_hash: string
          sale_id: string
          session_id?: string | null
          vat_amount_cents?: number | null
        }
        Update: {
          actor_id?: string
          amount_cents?: number
          branch_id?: string
          business_id?: string
          created_at?: string
          fiscal_snapshot?: Json | null
          id?: string
          idempotency_key?: string
          manually_confirmed?: boolean
          method?: string
          net_amount_cents?: number | null
          reason?: string
          reference?: string | null
          request_hash?: string
          sale_id?: string
          session_id?: string | null
          vat_amount_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_return_headers_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_return_headers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_return_headers_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "pronto_sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_return_headers_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "pronto_cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_18"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_19"
            columns: ["business_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "pronto_sales"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_20"
            columns: ["business_id", "session_id"]
            isOneToOne: false
            referencedRelation: "pronto_cash_sessions"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_return_lines: {
        Row: {
          batch_id: string | null
          business_id: string
          created_at: string
          id: string
          net_amount_cents: number | null
          product_id: string
          qty: number
          resellable: boolean
          return_id: string
          vat_amount_cents: number | null
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          business_id: string
          created_at?: string
          id?: string
          net_amount_cents?: number | null
          product_id: string
          qty: number
          resellable: boolean
          return_id: string
          vat_amount_cents?: number | null
        }
        Update: {
          batch_id?: string | null
          business_id?: string
          created_at?: string
          id?: string
          net_amount_cents?: number | null
          product_id?: string
          qty?: number
          resellable?: boolean
          return_id?: string
          vat_amount_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_return_lines_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "pronto_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_return_lines_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_return_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "pronto_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_return_lines_return_id_fkey"
            columns: ["return_id"]
            isOneToOne: false
            referencedRelation: "pronto_return_headers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_21"
            columns: ["business_id", "batch_id"]
            isOneToOne: false
            referencedRelation: "pronto_batches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_22"
            columns: ["business_id", "product_id"]
            isOneToOne: false
            referencedRelation: "pronto_products"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_23"
            columns: ["business_id", "return_id"]
            isOneToOne: false
            referencedRelation: "pronto_return_headers"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_sale_catalog_preferences: {
        Row: {
          branch_id: string
          business_id: string
          category_order: string[]
          favorite_product_ids: string[]
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          business_id: string
          category_order?: string[]
          favorite_product_ids?: string[]
        }
        Update: {
          branch_id?: string
          business_id?: string
          category_order?: string[]
          favorite_product_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "pronto_sale_catalog_preferences_business_id_branch_id_fkey"
            columns: ["business_id", "branch_id"]
            isOneToOne: true
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_sale_items: {
        Row: {
          business_id: string
          fiscal_exemption_reason: string | null
          fiscal_rate_bps: number | null
          fiscal_treatment: string | null
          id: string
          line_total_cents: number
          net_amount_cents: number | null
          product_id: string
          qty: number
          sale_id: string
          snapshot_name: string
          unit_price_cents: number
          vat_amount_cents: number | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          fiscal_exemption_reason?: string | null
          fiscal_rate_bps?: number | null
          fiscal_treatment?: string | null
          id?: string
          line_total_cents: number
          net_amount_cents?: number | null
          product_id: string
          qty: number
          sale_id: string
          snapshot_name: string
          unit_price_cents: number
          vat_amount_cents?: number | null
        }
        Update: {
          business_id?: string
          fiscal_exemption_reason?: string | null
          fiscal_rate_bps?: number | null
          fiscal_treatment?: string | null
          id?: string
          line_total_cents?: number
          net_amount_cents?: number | null
          product_id?: string
          qty?: number
          sale_id?: string
          snapshot_name?: string
          unit_price_cents?: number
          vat_amount_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_sale_items_business_id_product_id_fkey"
            columns: ["business_id", "product_id"]
            isOneToOne: false
            referencedRelation: "pronto_products"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_sale_items_business_id_sale_id_fkey"
            columns: ["business_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "pronto_sales"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_sale_receipt_preferences: {
        Row: {
          business_id: string
          footer_note: string
          paper_format: string
          show_logo: boolean
          thermal_layout: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          footer_note?: string
          paper_format?: string
          show_logo?: boolean
          thermal_layout?: string
        }
        Update: {
          business_id?: string
          footer_note?: string
          paper_format?: string
          show_logo?: boolean
          thermal_layout?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_sale_receipt_preferences_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_sales: {
        Row: {
          branch_id: string
          business_id: string
          created_at: string
          customer_id: string | null
          customer_name_snapshot: string | null
          customer_phone_snapshot: string | null
          discount_cents: number
          fiscal_snapshot: Json | null
          id: string
          idempotency_key: string
          method: string
          net_subtotal_cents: number | null
          request_hash: string
          seller_id: string
          session_id: string | null
          status: string
          subtotal_cents: number
          total_cents: number
          vat_amount_cents: number | null
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          business_id: string
          created_at?: string
          customer_id?: string | null
          customer_name_snapshot?: string | null
          customer_phone_snapshot?: string | null
          discount_cents?: number
          fiscal_snapshot?: Json | null
          id?: string
          idempotency_key: string
          method: string
          net_subtotal_cents?: number | null
          request_hash?: string
          seller_id: string
          session_id?: string | null
          status?: string
          subtotal_cents: number
          total_cents: number
          vat_amount_cents?: number | null
        }
        Update: {
          branch_id?: string
          business_id?: string
          created_at?: string
          customer_id?: string | null
          customer_name_snapshot?: string | null
          customer_phone_snapshot?: string | null
          discount_cents?: number
          fiscal_snapshot?: Json | null
          id?: string
          idempotency_key?: string
          method?: string
          net_subtotal_cents?: number | null
          request_hash?: string
          seller_id?: string
          session_id?: string | null
          status?: string
          subtotal_cents?: number
          total_cents?: number
          vat_amount_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_sales_business_id_branch_id_fkey"
            columns: ["business_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_sales_business_id_customer_id_fkey"
            columns: ["business_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "pronto_customers"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_sales_business_id_session_id_fkey"
            columns: ["business_id", "session_id"]
            isOneToOne: false
            referencedRelation: "pronto_cash_sessions"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_shop_navigation_preferences: {
        Row: {
          business_id: string
          role: string
          shortcut_views: string[]
          start_view: string | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          role: string
          shortcut_views?: string[]
          start_view?: string | null
        }
        Update: {
          business_id?: string
          role?: string
          shortcut_views?: string[]
          start_view?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_shop_navigation_preferences_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_staff_access_rules: {
        Row: {
          business_id: string
          end_time: string
          manual_mode: string
          schedule_enabled: boolean
          start_time: string
          updated_at: string
          updated_by: string | null
          user_id: string
          weekdays: number[]
        }
        ComputedFields: never
        Insert: {
          business_id: string
          end_time?: string
          manual_mode?: string
          schedule_enabled?: boolean
          start_time?: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
          weekdays?: number[]
        }
        Update: {
          business_id?: string
          end_time?: string
          manual_mode?: string
          schedule_enabled?: boolean
          start_time?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
          weekdays?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "pronto_staff_access_rules_business_id_user_id_fkey"
            columns: ["business_id", "user_id"]
            isOneToOne: true
            referencedRelation: "pronto_memberships"
            referencedColumns: ["business_id", "user_id"]
          },
        ]
      }
      pronto_stock_movements: {
        Row: {
          actor_id: string | null
          batch_id: string | null
          business_id: string
          created_at: string
          id: string
          kind: string
          product_id: string
          qty_delta: number
          reason: string | null
          reference_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          batch_id?: string | null
          business_id: string
          created_at?: string
          id?: string
          kind: string
          product_id: string
          qty_delta: number
          reason?: string | null
          reference_id?: string | null
        }
        Update: {
          actor_id?: string | null
          batch_id?: string | null
          business_id?: string
          created_at?: string
          id?: string
          kind?: string
          product_id?: string
          qty_delta?: number
          reason?: string | null
          reference_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_stock_movements_business_id_batch_id_fkey"
            columns: ["business_id", "batch_id"]
            isOneToOne: false
            referencedRelation: "pronto_batches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "pronto_stock_movements_business_id_product_id_fkey"
            columns: ["business_id", "product_id"]
            isOneToOne: false
            referencedRelation: "pronto_products"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_stock_transfer_lines: {
        Row: {
          business_id: string
          created_at: string
          expires_on: string | null
          id: string
          lot_number: string | null
          quantity: number
          source_batch_id: string
          source_product_id: string
          target_product_id: string | null
          transfer_id: string
          unit_cost_cents: number | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string
          expires_on?: string | null
          id?: string
          lot_number?: string | null
          quantity: number
          source_batch_id: string
          source_product_id: string
          target_product_id?: string | null
          transfer_id: string
          unit_cost_cents?: number | null
        }
        Update: {
          business_id?: string
          created_at?: string
          expires_on?: string | null
          id?: string
          lot_number?: string | null
          quantity?: number
          source_batch_id?: string
          source_product_id?: string
          target_product_id?: string | null
          transfer_id?: string
          unit_cost_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pronto_stock_transfer_lines_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_stock_transfer_lines_source_batch_id_fkey"
            columns: ["source_batch_id"]
            isOneToOne: false
            referencedRelation: "pronto_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_stock_transfer_lines_source_product_id_fkey"
            columns: ["source_product_id"]
            isOneToOne: false
            referencedRelation: "pronto_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_stock_transfer_lines_target_product_id_fkey"
            columns: ["target_product_id"]
            isOneToOne: false
            referencedRelation: "pronto_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_stock_transfer_lines_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "pronto_stock_transfers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_24"
            columns: ["business_id", "source_batch_id"]
            isOneToOne: false
            referencedRelation: "pronto_batches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_25"
            columns: ["business_id", "source_product_id"]
            isOneToOne: false
            referencedRelation: "pronto_products"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_26"
            columns: ["business_id", "target_product_id"]
            isOneToOne: false
            referencedRelation: "pronto_products"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_27"
            columns: ["business_id", "transfer_id"]
            isOneToOne: false
            referencedRelation: "pronto_stock_transfers"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_stock_transfers: {
        Row: {
          business_id: string
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          id: string
          idempotency_key: string
          reason: string
          received_at: string | null
          received_by: string | null
          request_hash: string
          sent_by: string
          source_branch_id: string
          status: string
          target_branch_id: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          id?: string
          idempotency_key: string
          reason: string
          received_at?: string | null
          received_by?: string | null
          request_hash: string
          sent_by: string
          source_branch_id: string
          status?: string
          target_branch_id: string
        }
        Update: {
          business_id?: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          id?: string
          idempotency_key?: string
          reason?: string
          received_at?: string | null
          received_by?: string | null
          request_hash?: string
          sent_by?: string
          source_branch_id?: string
          status?: string
          target_branch_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_stock_transfers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_stock_transfers_source_branch_id_fkey"
            columns: ["source_branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_stock_transfers_target_branch_id_fkey"
            columns: ["target_branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_28"
            columns: ["business_id", "source_branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "tenant_scope_fk_29"
            columns: ["business_id", "target_branch_id"]
            isOneToOne: false
            referencedRelation: "pronto_branches"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      pronto_subscriptions: {
        Row: {
          business_id: string
          cancelled: boolean
          expires_at: string
          plan_id: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          cancelled?: boolean
          expires_at: string
          plan_id: string
        }
        Update: {
          business_id?: string
          cancelled?: boolean
          expires_at?: string
          plan_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_subscriptions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pronto_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "pronto_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      pronto_suppliers: {
        Row: {
          active: boolean
          address: string | null
          business_id: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address?: string | null
          business_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          address?: string | null
          business_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pronto_suppliers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "pronto_businesses"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      pronto_hr_salary_balances: {
        Row: {
          balance_cents: number | null
          business_id: string | null
          id: string | null
          month: string | null
          net_cents: number | null
          paid_cents: number | null
          payment_status: string | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "pronto_hr_payroll_business_id_month_fkey"
            columns: ["business_id", "month"]
            isOneToOne: false
            referencedRelation: "pronto_hr_payroll_periods"
            referencedColumns: ["business_id", "month"]
          },
        ]
      }
    }
    Functions: {
      pronto_admin_fiscal_compliance_record: {
        Args: {
          p_business: string
          p_evidence: string
          p_expected: number
          p_reason: string
          p_stage: string
          p_version: string
        }
        Returns: number
      }
      pronto_admin_fiscal_compliance_snapshot: {
        Args: { p_page?: number }
        Returns: Json
      }
      pronto_admin_fiscal_control_snapshot: {
        Args: { p_page?: number; p_status?: string; p_type?: string }
        Returns: Json
      }
      pronto_admin_fiscal_model_review: {
        Args: {
          p_action: string
          p_evidence: string
          p_expected: number
          p_reason: string
          p_type: string
          p_version: string
        }
        Returns: number
      }
      pronto_admin_fiscal_series_action: {
        Args: {
          p_action: string
          p_evidence: string
          p_expected_number: number
          p_expected_status: string
          p_reason: string
          p_series: string
        }
        Returns: number
      }
      pronto_admin_mutation: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_admin_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      pronto_admin_password_recovery: {
        Args: {
          p_business: string
          p_reason: string
          p_stage: string
          p_target: string
          p_verified: boolean
        }
        Returns: boolean
      }
      pronto_admin_pgc_catalog_review: {
        Args: {
          p_expected: number
          p_legal: string
          p_reason: string
          p_stage: string
          p_version: string
        }
        Returns: number
      }
      pronto_admin_pgc_catalog_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      pronto_admin_restaurant_premium: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      pronto_admin_set_restaurant_premium: {
        Args: {
          p_action: string
          p_branch: string
          p_business: string
          p_days: number
          p_reason: string
          p_revision: number
        }
        Returns: Json
      }
      pronto_admin_status: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      pronto_cash_control: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_cash_shift_notices: {
        Args: {
          p_branch: string
          p_business: string
          p_kind: string
          p_page: number
          p_session: string
        }
        Returns: Json
      }
      pronto_cash_xz: {
        Args: {
          p_branch: string
          p_business: string
          p_kind: string
          p_session: string
        }
        Returns: Json
      }
      pronto_catalog_lifecycle: {
        Args: {
          p_action: string
          p_branch_id: string
          p_business_id: string
          p_expected_revision?: number
          p_kind: string
          p_record_id: string
        }
        Returns: Json
      }
      pronto_comanda_branches: { Args: { p_business: string }; Returns: Json }
      pronto_comanda_businesses: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      pronto_credit_snapshot: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_finance_action: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_finance_snapshot: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_fiscal_correction_register: {
        Args: {
          p_branch?: string
          p_business: string
          p_from: string
          p_series?: string
          p_to: string
          p_type?: string
        }
        Returns: Json
      }
      pronto_fiscal_document_issue: {
        Args: {
          p_business: string
          p_key: string
          p_payment: string
          p_sale: string
          p_series: string
          p_type: string
        }
        Returns: string
      }
      pronto_fiscal_document_preview: {
        Args: {
          p_business: string
          p_payment?: string
          p_sale?: string
          p_type: string
        }
        Returns: Json
      }
      pronto_fiscal_experimental_xml: {
        Args: { p_business: string; p_month: string }
        Returns: Json
      }
      pronto_fiscal_interchange_source: {
        Args: { p_business: string; p_month: string }
        Returns: Json
      }
      pronto_fiscal_invoice_register: {
        Args: {
          p_branch?: string
          p_business: string
          p_from: string
          p_series?: string
          p_to: string
          p_type?: string
        }
        Returns: Json
      }
      pronto_fiscal_invoice_settlement_register: {
        Args: {
          p_branch?: string
          p_business: string
          p_from: string
          p_series?: string
          p_status?: string
          p_to: string
          p_type?: string
        }
        Returns: Json
      }
      pronto_fiscal_monthly_maps: {
        Args: { p_business: string; p_month: string }
        Returns: Json
      }
      pronto_fiscal_note_issue: {
        Args: {
          p_adjustments: Json
          p_business: string
          p_key: string
          p_original: string
          p_reason: string
          p_series: string
          p_type: string
        }
        Returns: string
      }
      pronto_fiscal_note_preview: {
        Args: {
          p_adjustments: Json
          p_business: string
          p_original: string
          p_reason: string
          p_type: string
        }
        Returns: Json
      }
      pronto_fiscal_record_export: {
        Args: {
          p_business: string
          p_filename: string
          p_format: string
          p_from: string
          p_hash: string
          p_kind: string
          p_request: string
          p_scope: string
          p_size: number
          p_to: string
        }
        Returns: Json
      }
      pronto_fiscal_sale_identity_save: {
        Args: {
          p_address: string
          p_business: string
          p_name: string
          p_nib: string
          p_nuit: string
          p_reason: string
          p_sale: string
          p_state: boolean
        }
        Returns: Json
      }
      pronto_fiscal_series_manage: { Args: { p_data: Json }; Returns: string }
      pronto_fiscal_settings_save: { Args: { p_data: Json }; Returns: Json }
      pronto_fiscal_workbench: { Args: { p_business: string }; Returns: Json }
      pronto_gl_config_save: {
        Args: {
          p_bank: string
          p_business: string
          p_cash: string
          p_emola: string
          p_enabled: boolean
          p_mpesa: string
          p_revenue: string
        }
        Returns: Json
      }
      pronto_gl_post_document: {
        Args: { p_business: string; p_document: string }
        Returns: string
      }
      pronto_gl_post_operation: {
        Args: {
          p_account?: string
          p_business: string
          p_cost?: number
          p_evidence?: string
          p_kind: string
          p_source: string
        }
        Returns: string
      }
      pronto_gl_release_status: {
        Args: { p_business: string }
        Returns: boolean
      }
      pronto_gl_report: {
        Args: {
          p_account?: string
          p_branch?: string
          p_business: string
          p_from: string
          p_kind: string
          p_to: string
        }
        Returns: Json
      }
      pronto_gl_trial_balance: {
        Args: {
          p_branch?: string
          p_business: string
          p_from: string
          p_include_zero?: boolean
          p_to: string
        }
        Returns: Json
      }
      pronto_gl_vat_assessment: {
        Args: { p_business: string; p_month: string }
        Returns: Json
      }
      pronto_gl_vat_close: {
        Args: {
          p_business: string
          p_confirm: boolean
          p_month: string
          p_prior_filing: string
        }
        Returns: string
      }
      pronto_gl_vat_preview_adjustment: {
        Args: {
          p_business: string
          p_decrease: number
          p_import_deduction: number
          p_increase: number
          p_month: string
          p_prior_credit: number
          p_reference: string
        }
        Returns: Json
      }
      pronto_gl_workbench: { Args: { p_business: string }; Returns: Json }
      pronto_hold_action: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_hold_list: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_hr_payroll_roster: {
        Args: { p_business: string }
        Returns: {
          name: string
          role: string
          user_id: string
        }[]
      }
      pronto_hr_record_salary_payment: {
        Args: {
          p_amount: number
          p_business: string
          p_method: string
          p_reference: string
          p_request: string
          p_user: string
        }
        Returns: Json
      }
      pronto_import_products_csv: { Args: { p_data: Json }; Returns: Json }
      pronto_incoming_transfer_notices: {
        Args: {
          p_branch: string
          p_business: string
          p_page: number
          p_transfer: string
        }
        Returns: Json
      }
      pronto_inspection_admin: {
        Args: {
          p_action: string
          p_business: string
          p_hours?: number
          p_inspector?: string
          p_reference?: string
        }
        Returns: Json
      }
      pronto_inspection_read: {
        Args: {
          p_export?: boolean
          p_from?: string
          p_section: string
          p_to?: string
        }
        Returns: Json
      }
      pronto_inventory_action: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_inventory_snapshot: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_kitchen_businesses: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      pronto_kitchen_cancel: {
        Args: {
          p_branch: string
          p_business: string
          p_item: string
          p_reason: string
          p_tab: string
        }
        Returns: Json
      }
      pronto_kitchen_eta_queue: {
        Args: {
          p_after_id: string
          p_after_priority?: number
          p_after_state?: string
          p_after_time: string
          p_branch: string
          p_business: string
        }
        Returns: Json
      }
      pronto_kitchen_queue: {
        Args: {
          p_after_id: string
          p_after_time: string
          p_branch: string
          p_business: string
        }
        Returns: Json
      }
      pronto_kitchen_today: {
        Args: {
          p_after_id: string
          p_after_time: string
          p_branch: string
          p_business: string
        }
        Returns: Json
      }
      pronto_kitchen_update: {
        Args: {
          p_business: string
          p_item: string
          p_status: string
          p_tab: string
        }
        Returns: Json
      }
      pronto_login_email_for_phone: {
        Args: { p_phone: string }
        Returns: string
      }
      pronto_manage_branch: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_medicine_upsert: { Args: { p_data: Json }; Returns: Json }
      pronto_merchant_action: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_merchant_snapshot: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_my_access_status: { Args: { p_business?: string }; Returns: Json }
      pronto_my_trial_status: { Args: { p_business_id: string }; Returns: Json }
      pronto_operations_dashboard: {
        Args: {
          p_before_at: string
          p_before_key: string
          p_branch: string
          p_business: string
          p_category: string
          p_end: string
          p_start: string
        }
        Returns: Json
      }
      pronto_owner_assign_staff: {
        Args: {
          p_business: string
          p_display_name: string
          p_role: string
          p_user: string
        }
        Returns: Json
      }
      pronto_owner_assign_staff_with_branches: {
        Args: {
          p_branches: string[]
          p_business: string
          p_display_name: string
          p_role: string
          p_user: string
        }
        Returns: Json
      }
      pronto_owner_audit_chain_check: {
        Args: { p_business: string }
        Returns: Json
      }
      pronto_owner_audit_snapshot: {
        Args: { p_business: string; p_limit?: number; p_page?: number }
        Returns: Json
      }
      pronto_owner_counter_shift_summary: {
        Args: {
          p_branch: string
          p_business: string
          p_end: string
          p_page: number
          p_start: string
        }
        Returns: Json
      }
      pronto_owner_fiscal_journal: {
        Args: { p_before?: number; p_business: string }
        Returns: Json
      }
      pronto_owner_invite_allowed: {
        Args: { p_business: string }
        Returns: boolean
      }
      pronto_owner_set_staff_branches: {
        Args: { p_branches: string[]; p_business: string; p_user: string }
        Returns: Json
      }
      pronto_owner_staff_access_action: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_owner_staff_action: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_owner_staff_snapshot: {
        Args: { p_business: string }
        Returns: Json
      }
      pronto_owner_suspended_cash_close: {
        Args: { p_data: Json }
        Returns: Json
      }
      pronto_owner_suspended_cash_snapshot: {
        Args: { p_business: string }
        Returns: Json
      }
      pronto_pgc_initialize: {
        Args: { p_business: string; p_regime: string }
        Returns: Json
      }
      pronto_pgc_subaccount: {
        Args: { p_business: string; p_name: string; p_parent: string }
        Returns: string
      }
      pronto_pharmacy_action: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_pharmacy_lot_action: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_pharmacy_sale_lots: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_pharmacy_snapshot: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_pharmacy_trace_snapshot: {
        Args: {
          p_branch: string
          p_business: string
          p_from: string
          p_to: string
        }
        Returns: Json
      }
      pronto_photo_attach: { Args: { p_data: Json }; Returns: Json }
      pronto_pin_recovery_service: {
        Args: { p_new_pin: string; p_user: string }
        Returns: Json
      }
      pronto_product_attach_and_activate: {
        Args: { p_data: Json }
        Returns: Json
      }
      pronto_product_create_pending_photo: {
        Args: { p_data: Json }
        Returns: Json
      }
      pronto_product_fraction: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_product_import: { Args: { p_data: Json }; Returns: Json }
      pronto_public_restaurant_menu: { Args: { p_slug: string }; Returns: Json }
      pronto_public_restaurant_table: {
        Args: { p_slug: string }
        Returns: Json
      }
      pronto_reports_snapshot: {
        Args: {
          p_branch: string
          p_business: string
          p_end: string
          p_start: string
        }
        Returns: Json
      }
      pronto_restaurant_action: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_restaurant_campaigns: {
        Args: {
          p_action: string
          p_branch: string
          p_business: string
          p_data?: Json
        }
        Returns: Json
      }
      pronto_restaurant_checkout: {
        Args: {
          p_action: string
          p_branch: string
          p_business: string
          p_data?: Json
          p_tab: string
        }
        Returns: Json
      }
      pronto_restaurant_eta: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_restaurant_eta_configure: {
        Args: {
          p_branch: string
          p_business: string
          p_config: Json
          p_reason: string
          p_revision: number
          p_sector: string
        }
        Returns: Json
      }
      pronto_restaurant_eta_priority: {
        Args: {
          p_branch: string
          p_business: string
          p_item: string
          p_priority: number
          p_reason: string
          p_revision: number
        }
        Returns: Json
      }
      pronto_restaurant_guest: {
        Args: {
          p_action: string
          p_device?: string
          p_new_secret?: string
          p_secret: string
          p_slug: string
        }
        Returns: Json
      }
      pronto_restaurant_guest_birthday: {
        Args: {
          p_action?: string
          p_data?: Json
          p_secret: string
          p_slug: string
        }
        Returns: Json
      }
      pronto_restaurant_guest_catalog: {
        Args: { p_secret: string; p_slug: string }
        Returns: Json
      }
      pronto_restaurant_guest_decide: {
        Args: {
          p_action: string
          p_branch: string
          p_business: string
          p_confirmed?: boolean
          p_reason?: string
          p_revision: number
          p_session: string
        }
        Returns: Json
      }
      pronto_restaurant_guest_eta: {
        Args: {
          p_items?: Json
          p_menu_revision?: number
          p_secret: string
          p_slug: string
        }
        Returns: Json
      }
      pronto_restaurant_guest_identify: {
        Args: {
          p_accepted: boolean
          p_name: string
          p_notice_version: string
          p_phone: string
          p_secret: string
          p_slug: string
        }
        Returns: Json
      }
      pronto_restaurant_guest_item_deliver: {
        Args: {
          p_branch: string
          p_business: string
          p_item: string
          p_tab: string
        }
        Returns: Json
      }
      pronto_restaurant_guest_loyalty: {
        Args: {
          p_action?: string
          p_data?: Json
          p_secret: string
          p_slug: string
        }
        Returns: Json
      }
      pronto_restaurant_guest_order_decide: {
        Args: {
          p_accepted: number[]
          p_branch: string
          p_business: string
          p_confirmed: boolean
          p_key: string
          p_order: string
          p_reason: string
          p_revision: number
        }
        Returns: Json
      }
      pronto_restaurant_guest_order_lookup: {
        Args: {
          p_branch: string
          p_business: string
          p_key: string
          p_order: string
        }
        Returns: Json
      }
      pronto_restaurant_guest_order_queue: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_restaurant_guest_orders: {
        Args: { p_key?: string; p_secret: string; p_slug: string }
        Returns: Json
      }
      pronto_restaurant_guest_queue: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_restaurant_guest_reward_request: {
        Args: {
          p_action?: string
          p_data?: Json
          p_secret: string
          p_slug: string
        }
        Returns: Json
      }
      pronto_restaurant_guest_service: {
        Args: {
          p_action: string
          p_data?: Json
          p_secret: string
          p_slug: string
        }
        Returns: Json
      }
      pronto_restaurant_guest_submit: {
        Args: {
          p_expected_total_cents: number
          p_items: Json
          p_key: string
          p_menu_revision: number
          p_secret: string
          p_slug: string
        }
        Returns: Json
      }
      pronto_restaurant_loyalty: {
        Args: {
          p_action: string
          p_branch: string
          p_business: string
          p_data?: Json
        }
        Returns: Json
      }
      pronto_restaurant_loyalty_reservation: {
        Args: {
          p_action: string
          p_branch: string
          p_business: string
          p_data?: Json
        }
        Returns: Json
      }
      pronto_restaurant_loyalty_review: {
        Args: {
          p_action: string
          p_branch: string
          p_business: string
          p_data?: Json
        }
        Returns: Json
      }
      pronto_restaurant_loyalty_reward_decision: {
        Args: {
          p_action: string
          p_branch: string
          p_business: string
          p_data?: Json
        }
        Returns: Json
      }
      pronto_restaurant_menu: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_restaurant_menu_save: {
        Args: {
          p_action: string
          p_branch: string
          p_business: string
          p_content: Json
          p_revision: number
        }
        Returns: Json
      }
      pronto_restaurant_premium_status: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_restaurant_recipe: {
        Args: {
          p_action: string
          p_branch: string
          p_business: string
          p_expected_revision?: number
          p_ingredients?: Json
          p_operation?: string
          p_product: string
          p_yield?: number
        }
        Returns: Json
      }
      pronto_restaurant_reports: {
        Args: {
          p_branch: string
          p_business: string
          p_end: string
          p_start: string
        }
        Returns: Json
      }
      pronto_restaurant_service_decide: {
        Args: {
          p_action: string
          p_branch: string
          p_business: string
          p_key: string
          p_reason?: string
          p_request: string
          p_revision: number
        }
        Returns: Json
      }
      pronto_restaurant_service_lookup: {
        Args: {
          p_branch: string
          p_business: string
          p_key: string
          p_request: string
        }
        Returns: Json
      }
      pronto_restaurant_service_queue: {
        Args: {
          p_after_created_at?: string
          p_after_id?: string
          p_branch: string
          p_business: string
        }
        Returns: Json
      }
      pronto_restaurant_snapshot: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_restaurant_table_qr: {
        Args: {
          p_action: string
          p_branch: string
          p_business: string
          p_revision?: number
          p_table?: string
        }
        Returns: Json
      }
      pronto_restock_action: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_restock_decision_notices: {
        Args: {
          p_branch: string
          p_business: string
          p_page: number
          p_request: string
        }
        Returns: Json
      }
      pronto_restock_snapshot: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_return_action: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_return_snapshot: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_self_service_register: { Args: { p_data: Json }; Returns: Json }
      pronto_session_pin: {
        Args: { p_action: string; p_current_pin?: string; p_pin?: string }
        Returns: Json
      }
      pronto_set_restaurant_service: {
        Args: { p_branch: string; p_business: string; p_service: string }
        Returns: string
      }
      pronto_shift_handover_action: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_shift_handover_snapshot: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_software_manual_read: {
        Args: { p_admin?: boolean }
        Returns: Json
      }
      pronto_software_manual_save: {
        Args: {
          p_audience: string
          p_body: string
          p_chapter: string
          p_expected: number
          p_publish: boolean
          p_title: string
        }
        Returns: Json
      }
      pronto_software_memory_read: {
        Args: { p_admin?: boolean }
        Returns: Json
      }
      pronto_software_memory_save: {
        Args: {
          p_body: string
          p_expected: number
          p_publish: boolean
          p_title: string
        }
        Returns: Json
      }
      pronto_stock_conference_snapshot: {
        Args: {
          p_branch: string
          p_business: string
          p_end: string
          p_start: string
        }
        Returns: Json
      }
      pronto_stock_usage_action: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_stock_usage_snapshot: {
        Args: { p_branch: string; p_business: string }
        Returns: Json
      }
      pronto_tax_process_download: {
        Args: { p_admin: boolean; p_business: string; p_revision: number }
        Returns: Json
      }
      pronto_tax_process_read: {
        Args: { p_admin?: boolean; p_business: string }
        Returns: Json
      }
      pronto_tax_process_review: {
        Args: {
          p_business: string
          p_decision: string
          p_expected: number
          p_reason: string
          p_reference: string
        }
        Returns: number
      }
      pronto_tax_process_upload: {
        Args: {
          p_base64: string
          p_business: string
          p_expected: number
          p_kind: string
          p_reference: string
        }
        Returns: number
      }
      pronto_training_progress: {
        Args: {
          p_answers?: Json
          p_business: string
          p_lesson?: string
          p_team?: boolean
        }
        Returns: Json
      }
      pronto_transfer_action: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_transfer_snapshot: { Args: { p_business: string }; Returns: Json }
      pronto_trial_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      pronto_ubuntu_admin_control: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_ubuntu_admin_critical: {
        Args: { p_action: string; p_data: Json }
        Returns: Json
      }
      pronto_ubuntu_admin_insights: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      pronto_vat_catalog_read: { Args: { p_admin?: boolean }; Returns: Json }
      pronto_vat_catalog_schedule: {
        Args: {
          p_effective: string
          p_expected: number
          p_rate: number
          p_reference: string
          p_scope: string
          p_treatment: string
        }
        Returns: number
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

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
