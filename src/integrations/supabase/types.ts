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
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      companies: {
        Row: {
          address: string | null
          cep: string | null
          city: string | null
          cnpj: string | null
          created_at: string
          has_expedition: boolean
          id: string
          legal_name: string | null
          name: string
          neighborhood: string | null
          phone: string | null
          slug: string
          state: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          cep?: string | null
          city?: string | null
          cnpj?: string | null
          created_at?: string
          has_expedition?: boolean
          id?: string
          legal_name?: string | null
          name: string
          neighborhood?: string | null
          phone?: string | null
          slug: string
          state?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          cep?: string | null
          city?: string | null
          cnpj?: string | null
          created_at?: string
          has_expedition?: boolean
          id?: string
          legal_name?: string | null
          name?: string
          neighborhood?: string | null
          phone?: string | null
          slug?: string
          state?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      consultants: {
        Row: {
          company_id: string
          created_at: string | null
          id: string
          name: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string
          created_at?: string | null
          id?: string
          name: string
          updated_at?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string | null
          id?: string
          name?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "consultants_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      drivers: {
        Row: {
          color: string
          company_id: string
          created_at: string | null
          default_vehicle_id: string | null
          id: string
          name: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          color: string
          company_id?: string
          created_at?: string | null
          default_vehicle_id?: string | null
          id?: string
          name: string
          updated_at?: string | null
        }
        Update: {
          color?: string
          company_id?: string
          created_at?: string | null
          default_vehicle_id?: string | null
          id?: string
          name?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "drivers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drivers_default_vehicle_id_fkey"
            columns: ["default_vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      expedition_infos: {
        Row: {
          company_id: string
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expedition_infos_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      expedition_order_items: {
        Row: {
          checked: boolean
          checked_at: string | null
          checked_by: string | null
          checked_qty: number
          checked2: boolean
          checked2_at: string | null
          checked2_by: string | null
          checked2_qty: number
          code: string | null
          created_at: string
          expedition_order_id: string
          family: string | null
          id: string
          name: string
          quantity: number
          total_value: number | null
          unit: string | null
          unit_value: number | null
        }
        ComputedFields: never
        Insert: {
          checked?: boolean
          checked_at?: string | null
          checked_by?: string | null
          checked_qty?: number
          checked2?: boolean
          checked2_at?: string | null
          checked2_by?: string | null
          checked2_qty?: number
          code?: string | null
          created_at?: string
          expedition_order_id: string
          family?: string | null
          id?: string
          name: string
          quantity?: number
          total_value?: number | null
          unit?: string | null
          unit_value?: number | null
        }
        Update: {
          checked?: boolean
          checked_at?: string | null
          checked_by?: string | null
          checked_qty?: number
          checked2?: boolean
          checked2_at?: string | null
          checked2_by?: string | null
          checked2_qty?: number
          code?: string | null
          created_at?: string
          expedition_order_id?: string
          family?: string | null
          id?: string
          name?: string
          quantity?: number
          total_value?: number | null
          unit?: string | null
          unit_value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "expedition_order_items_expedition_order_id_fkey"
            columns: ["expedition_order_id"]
            isOneToOne: false
            referencedRelation: "expedition_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      expedition_orders: {
        Row: {
          address: string | null
          boat_info: string | null
          cep: string | null
          checked_at: string | null
          checked_by: string | null
          client: string
          client_document: string | null
          company_id: string
          created_at: string
          delivered_at: string | null
          delivered_by: string | null
          doc_number: string | null
          doc_type: string
          extra_info: string | null
          id: string
          issued_at: string | null
          neighborhood: string | null
          observation: string | null
          order_number: string | null
          route_id: string | null
          seller: string | null
          status: string
          total_value: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          boat_info?: string | null
          cep?: string | null
          checked_at?: string | null
          checked_by?: string | null
          client: string
          client_document?: string | null
          company_id: string
          created_at?: string
          delivered_at?: string | null
          delivered_by?: string | null
          doc_number?: string | null
          doc_type?: string
          extra_info?: string | null
          id?: string
          issued_at?: string | null
          neighborhood?: string | null
          observation?: string | null
          order_number?: string | null
          route_id?: string | null
          seller?: string | null
          status?: string
          total_value?: number | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          boat_info?: string | null
          cep?: string | null
          checked_at?: string | null
          checked_by?: string | null
          client?: string
          client_document?: string | null
          company_id?: string
          created_at?: string
          delivered_at?: string | null
          delivered_by?: string | null
          doc_number?: string | null
          doc_type?: string
          extra_info?: string | null
          id?: string
          issued_at?: string | null
          neighborhood?: string | null
          observation?: string | null
          order_number?: string | null
          route_id?: string | null
          seller?: string | null
          status?: string
          total_value?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expedition_orders_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expedition_orders_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      interior_conference_drafts: {
        Row: {
          base_version: string
          company_id: string
          data: NonNullable<Json>
          pedido_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          base_version: string
          company_id: string
          data?: NonNullable<Json>
          pedido_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          base_version?: string
          company_id?: string
          data?: NonNullable<Json>
          pedido_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "interior_conference_drafts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interior_conference_drafts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      interior_corrections: {
        Row: {
          corrigido_at: string
          corrigido_by: string | null
          corrigido_by_name: string | null
          enviado_omie_at: string | null
          erro_omie: string | null
          historico: NonNullable<Json>
          itens: NonNullable<Json>
          numero_pedido: string | null
          pedido_id: string
          qtd_volumes: number
          valor_total: number | null
        }
        ComputedFields: never
        Insert: {
          corrigido_at?: string
          corrigido_by?: string | null
          corrigido_by_name?: string | null
          enviado_omie_at?: string | null
          erro_omie?: string | null
          historico?: NonNullable<Json>
          itens?: NonNullable<Json>
          numero_pedido?: string | null
          pedido_id: string
          qtd_volumes: number
          valor_total?: number | null
        }
        Update: {
          corrigido_at?: string
          corrigido_by?: string | null
          corrigido_by_name?: string | null
          enviado_omie_at?: string | null
          erro_omie?: string | null
          historico?: NonNullable<Json>
          itens?: NonNullable<Json>
          numero_pedido?: string | null
          pedido_id?: string
          qtd_volumes?: number
          valor_total?: number | null
        }
        Relationships: []
      }
      interior_excluded_orders: {
        Row: {
          cliente: string | null
          excluded_at: string
          excluded_by: string | null
          excluded_by_name: string | null
          id: string
          motivo: string | null
          numero_pedido: string | null
          pedido_id: string
        }
        ComputedFields: never
        Insert: {
          cliente?: string | null
          excluded_at?: string
          excluded_by?: string | null
          excluded_by_name?: string | null
          id?: string
          motivo?: string | null
          numero_pedido?: string | null
          pedido_id: string
        }
        Update: {
          cliente?: string | null
          excluded_at?: string
          excluded_by?: string | null
          excluded_by_name?: string | null
          id?: string
          motivo?: string | null
          numero_pedido?: string | null
          pedido_id?: string
        }
        Relationships: []
      }
      interior_item_checks: {
        Row: {
          checked_at: string
          checked_by: string
          checked_by_name: string
          company_id: string
          cycle: string
          id: string
          pedido_id: string
          produto_id: string
          quantity_checked: number
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          checked_by?: string
          checked_by_name?: string
          company_id: string
          cycle?: string
          id?: string
          pedido_id: string
          produto_id: string
          quantity_checked: number
        }
        Update: {
          checked_at?: string
          checked_by?: string
          checked_by_name?: string
          company_id?: string
          cycle?: string
          id?: string
          pedido_id?: string
          produto_id?: string
          quantity_checked?: number
        }
        Relationships: [
          {
            foreignKeyName: "interior_item_checks_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      interior_omie_conferences: {
        Row: {
          company_id: string
          conferido_at: string
          conferido_by: string | null
          conferido_by_name: string | null
          id: string
          items: NonNullable<Json>
          numero_pedido_omie: string
          pedido_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          conferido_at?: string
          conferido_by?: string | null
          conferido_by_name?: string | null
          id?: string
          items?: NonNullable<Json>
          numero_pedido_omie: string
          pedido_id: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          conferido_at?: string
          conferido_by?: string | null
          conferido_by_name?: string | null
          id?: string
          items?: NonNullable<Json>
          numero_pedido_omie?: string
          pedido_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "interior_omie_conferences_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      interior_order_notes: {
        Row: {
          author_id: string
          author_name: string
          body: string
          company_id: string
          created_at: string
          edited_by: string | null
          edited_by_name: string | null
          id: string
          pedido_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string
          author_name?: string
          body: string
          company_id: string
          created_at?: string
          edited_by?: string | null
          edited_by_name?: string | null
          id?: string
          pedido_id: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          author_name?: string
          body?: string
          company_id?: string
          created_at?: string
          edited_by?: string | null
          edited_by_name?: string | null
          id?: string
          pedido_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "interior_order_notes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      interior_reopened_orders: {
        Row: {
          motivo: string | null
          numero_pedido: string | null
          pedido_id: string
          reopened_at: string
          reopened_by: string | null
          reopened_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          motivo?: string | null
          numero_pedido?: string | null
          pedido_id: string
          reopened_at?: string
          reopened_by?: string | null
          reopened_by_name?: string | null
        }
        Update: {
          motivo?: string | null
          numero_pedido?: string | null
          pedido_id?: string
          reopened_at?: string
          reopened_by?: string | null
          reopened_by_name?: string | null
        }
        Relationships: []
      }
      label_print_agents: {
        Row: {
          company_id: string
          created_at: string
          id: string
          last_seen_at: string | null
          name: string
          revoked_at: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          last_seen_at?: string | null
          name?: string
          revoked_at?: string | null
          token_hash: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          last_seen_at?: string | null
          name?: string
          revoked_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "label_print_agents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      label_print_jobs: {
        Row: {
          agent_id: string | null
          claimed_at: string | null
          company_id: string
          created_at: string
          created_by: string
          finished_at: string | null
          id: string
          message: string | null
          pages: NonNullable<Json>
          request_id: string
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          claimed_at?: string | null
          company_id: string
          created_at?: string
          created_by: string
          finished_at?: string | null
          id?: string
          message?: string | null
          pages: NonNullable<Json>
          request_id: string
          status?: string
          title: string
        }
        Update: {
          agent_id?: string | null
          claimed_at?: string | null
          company_id?: string
          created_at?: string
          created_by?: string
          finished_at?: string | null
          id?: string
          message?: string | null
          pages?: NonNullable<Json>
          request_id?: string
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "label_print_jobs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "label_print_agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "label_print_jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      manual_label_templates: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          created_by_name: string | null
          data: NonNullable<Json>
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          data?: NonNullable<Json>
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          data?: NonNullable<Json>
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "manual_label_templates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      omie_cache: {
        Row: {
          cache_key: string
          cache_value: NonNullable<Json>
          created_at: string
          expires_at: string
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          cache_value: NonNullable<Json>
          created_at?: string
          expires_at?: string
        }
        Update: {
          cache_key?: string
          cache_value?: NonNullable<Json>
          created_at?: string
          expires_at?: string
        }
        Relationships: []
      }
      omie_invoice_checks: {
        Row: {
          checked_at: string
          checked_by: string | null
          checked_by_name: string | null
          company_id: string
          doc_type: string
          id: string
          item_index: number
          nf_number: string
          product_code: string | null
          product_name: string
          quantity_checked: number | null
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          checked_by?: string | null
          checked_by_name?: string | null
          company_id: string
          doc_type: string
          id?: string
          item_index: number
          nf_number: string
          product_code?: string | null
          product_name: string
          quantity_checked?: number | null
        }
        Update: {
          checked_at?: string
          checked_by?: string | null
          checked_by_name?: string | null
          company_id?: string
          doc_type?: string
          id?: string
          item_index?: number
          nf_number?: string
          product_code?: string | null
          product_name?: string
          quantity_checked?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "omie_invoice_checks_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_methods: {
        Row: {
          company_id: string
          created_at: string | null
          id: string
          name: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string
          created_at?: string | null
          id?: string
          name: string
          updated_at?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string | null
          id?: string
          name?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_methods_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string | null
          email: string
          full_name: string | null
          id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email: string
          full_name?: string | null
          id: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string
          full_name?: string | null
          id?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      route_occurrence_photos: {
        Row: {
          created_at: string
          created_by: string | null
          file_name: string
          file_path: string
          file_size: number | null
          id: string
          occurrence_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          file_name: string
          file_path: string
          file_size?: number | null
          id?: string
          occurrence_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          file_name?: string
          file_path?: string
          file_size?: number | null
          id?: string
          occurrence_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_occurrence_photos_occurrence_id_fkey"
            columns: ["occurrence_id"]
            isOneToOne: false
            referencedRelation: "route_occurrences"
            referencedColumns: ["id"]
          },
        ]
      }
      route_occurrences: {
        Row: {
          cliente: boolean
          created_at: string
          created_by: string | null
          description: string
          id: string
          motorista: boolean
          route_id: string
          updated_at: string
          vendedor: boolean
        }
        ComputedFields: never
        Insert: {
          cliente?: boolean
          created_at?: string
          created_by?: string | null
          description: string
          id?: string
          motorista?: boolean
          route_id: string
          updated_at?: string
          vendedor?: boolean
        }
        Update: {
          cliente?: boolean
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          motorista?: boolean
          route_id?: string
          updated_at?: string
          vendedor?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "route_occurrences_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      route_products: {
        Row: {
          checked: boolean
          checked_at: string | null
          checked_by: string | null
          checked_by_name: string | null
          checked_qty: number
          checked2: boolean
          checked2_at: string | null
          checked2_by: string | null
          checked2_by_name: string | null
          checked2_qty: number
          code: string | null
          created_at: string
          family: string | null
          id: string
          name: string
          quantity: number
          route_id: string
          total_value: number | null
          unit: string | null
          unit_value: number | null
        }
        ComputedFields: never
        Insert: {
          checked?: boolean
          checked_at?: string | null
          checked_by?: string | null
          checked_by_name?: string | null
          checked_qty?: number
          checked2?: boolean
          checked2_at?: string | null
          checked2_by?: string | null
          checked2_by_name?: string | null
          checked2_qty?: number
          code?: string | null
          created_at?: string
          family?: string | null
          id?: string
          name: string
          quantity?: number
          route_id: string
          total_value?: number | null
          unit?: string | null
          unit_value?: number | null
        }
        Update: {
          checked?: boolean
          checked_at?: string | null
          checked_by?: string | null
          checked_by_name?: string | null
          checked_qty?: number
          checked2?: boolean
          checked2_at?: string | null
          checked2_by?: string | null
          checked2_by_name?: string | null
          checked2_qty?: number
          code?: string | null
          created_at?: string
          family?: string | null
          id?: string
          name?: string
          quantity?: number
          route_id?: string
          total_value?: number | null
          unit?: string | null
          unit_value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "route_products_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      route_receipts: {
        Row: {
          created_at: string
          expires_at: string | null
          file_name: string
          file_path: string
          file_size: number | null
          id: string
          route_id: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string | null
          file_name: string
          file_path: string
          file_size?: number | null
          id?: string
          route_id: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          file_name?: string
          file_path?: string
          file_size?: number | null
          id?: string
          route_id?: string
          uploaded_by?: string | null
        }
        Relationships: []
      }
      route_signatures: {
        Row: {
          created_at: string
          created_by: string | null
          expedition_order_id: string | null
          file_path: string
          id: string
          route_id: string | null
          signed_at: string
          signer_document: string | null
          signer_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expedition_order_id?: string | null
          file_path: string
          id?: string
          route_id?: string | null
          signed_at?: string
          signer_document?: string | null
          signer_name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expedition_order_id?: string | null
          file_path?: string
          id?: string
          route_id?: string | null
          signed_at?: string
          signer_document?: string | null
          signer_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_signatures_expedition_order_id_fkey"
            columns: ["expedition_order_id"]
            isOneToOne: false
            referencedRelation: "expedition_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_signatures_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      routes: {
        Row: {
          address: string | null
          boat_info: string | null
          cep: string | null
          city: string | null
          client: string
          client_trade_name: string | null
          company_id: string
          consultant_id: string | null
          created_at: string | null
          date: string
          driver_id: string | null
          geocode_approximate: boolean
          geocode_attempted_at: string | null
          id: string
          is_boat: boolean
          latitude: number | null
          location_link: string | null
          longitude: number | null
          neighborhood: string
          nfe_number: string | null
          observation: string | null
          order_number: number | null
          payment_method_id: string | null
          period: Database["public"]["Enums"]["period_type"]
          status: Database["public"]["Enums"]["status_type"] | null
          updated_at: string | null
          urgent: boolean
          vehicle_id: string | null
          volumes: number | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          boat_info?: string | null
          cep?: string | null
          city?: string | null
          client: string
          client_trade_name?: string | null
          company_id?: string
          consultant_id?: string | null
          created_at?: string | null
          date?: string
          driver_id?: string | null
          geocode_approximate?: boolean
          geocode_attempted_at?: string | null
          id?: string
          is_boat?: boolean
          latitude?: number | null
          location_link?: string | null
          longitude?: number | null
          neighborhood: string
          nfe_number?: string | null
          observation?: string | null
          order_number?: number | null
          payment_method_id?: string | null
          period: Database["public"]["Enums"]["period_type"]
          status?: Database["public"]["Enums"]["status_type"] | null
          updated_at?: string | null
          urgent?: boolean
          vehicle_id?: string | null
          volumes?: number | null
        }
        Update: {
          address?: string | null
          boat_info?: string | null
          cep?: string | null
          city?: string | null
          client?: string
          client_trade_name?: string | null
          company_id?: string
          consultant_id?: string | null
          created_at?: string | null
          date?: string
          driver_id?: string | null
          geocode_approximate?: boolean
          geocode_attempted_at?: string | null
          id?: string
          is_boat?: boolean
          latitude?: number | null
          location_link?: string | null
          longitude?: number | null
          neighborhood?: string
          nfe_number?: string | null
          observation?: string | null
          order_number?: number | null
          payment_method_id?: string | null
          period?: Database["public"]["Enums"]["period_type"]
          status?: Database["public"]["Enums"]["status_type"] | null
          updated_at?: string | null
          urgent?: boolean
          vehicle_id?: string | null
          volumes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "routes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routes_consultant_id_fkey"
            columns: ["consultant_id"]
            isOneToOne: false
            referencedRelation: "consultants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routes_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routes_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routes_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      technical_call_routes: {
        Row: {
          client: string | null
          company_id: string
          id: string
          os_id: string
          os_numero: string | null
          route_id: string | null
          sent_at: string
          sent_by: string | null
          sent_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          client?: string | null
          company_id: string
          id?: string
          os_id: string
          os_numero?: string | null
          route_id?: string | null
          sent_at?: string
          sent_by?: string | null
          sent_by_name?: string | null
        }
        Update: {
          client?: string | null
          company_id?: string
          id?: string
          os_id?: string
          os_numero?: string | null
          route_id?: string | null
          sent_at?: string
          sent_by?: string | null
          sent_by_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "technical_call_routes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "technical_call_routes_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      user_companies: {
        Row: {
          company_id: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_companies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicles: {
        Row: {
          apelido: string | null
          company_id: string
          created_at: string | null
          foto_url: string | null
          id: string
          plate: string
          plate_normalized: string | null
          smartgps_device_id: string | null
          smartgps_tracked: boolean
          updated_at: string | null
          vehicle_type: string
        }
        ComputedFields: never
        Insert: {
          apelido?: string | null
          company_id?: string
          created_at?: string | null
          foto_url?: string | null
          id?: string
          plate: string
          plate_normalized?: never
          smartgps_device_id?: string | null
          smartgps_tracked?: boolean
          updated_at?: string | null
          vehicle_type?: string
        }
        Update: {
          apelido?: string | null
          company_id?: string
          created_at?: string | null
          foto_url?: string | null
          id?: string
          plate?: string
          plate_normalized?: never
          smartgps_device_id?: string | null
          smartgps_tracked?: boolean
          updated_at?: string | null
          vehicle_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_set_profile_email: {
        Args: { _email: string; _user_id: string }
        Returns: undefined
      }
      can_check_interior: { Args: { _company_id: string }; Returns: boolean }
      claim_label_print_job: {
        Args: { p_agent_id: string }
        Returns: {
          agent_id: string | null
          claimed_at: string | null
          company_id: string
          created_at: string
          created_by: string
          finished_at: string | null
          id: string
          message: string | null
          pages: NonNullable<Json>
          request_id: string
          status: string
          title: string
        }[]
        SetofOptions: {
          from: "*"
          to: "label_print_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      clean_omie_cache: { Args: Record<PropertyKey, never>; Returns: undefined }
      confer_expedition_item: {
        Args: { _item_id: string; _qty: number; _step: number }
        Returns: {
          checked: boolean
          checked_at: string | null
          checked_by: string | null
          checked_qty: number
          checked2: boolean
          checked2_at: string | null
          checked2_by: string | null
          checked2_qty: number
          code: string | null
          created_at: string
          expedition_order_id: string
          family: string | null
          id: string
          name: string
          quantity: number
          total_value: number | null
          unit: string | null
          unit_value: number | null
        }
        SetofOptions: {
          from: "*"
          to: "expedition_order_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      confer_interior_item: {
        Args: {
          _company_id: string
          _cycle: string
          _pedido_id: string
          _produto_id: string
          _qty: number
          _total: number
        }
        Returns: undefined
      }
      confer_invoice_product: {
        Args: {
          _company_id: string
          _doc_type: string
          _item_index: number
          _nf_number: string
          _product_code: string
          _product_name: string
          _qty: number
          _total: number
        }
        Returns: undefined
      }
      confer_route_product: {
        Args: { _product_id: string; _qty: number; _step: number }
        Returns: {
          checked: boolean
          checked_at: string | null
          checked_by: string | null
          checked_by_name: string | null
          checked_qty: number
          checked2: boolean
          checked2_at: string | null
          checked2_by: string | null
          checked2_by_name: string | null
          checked2_qty: number
          code: string | null
          created_at: string
          family: string | null
          id: string
          name: string
          quantity: number
          route_id: string
          total_value: number | null
          unit: string | null
          unit_value: number | null
        }
        SetofOptions: {
          from: "*"
          to: "route_products"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      conference_report: {
        Args: { p_from?: string; p_to?: string }
        Returns: {
          company_id: string
          company_name: string
          company_slug: string
          conferred: number
          driver_id: string
          driver_name: string
          total: number
          without_products: number
        }[]
      }
      has_company_access: {
        Args: { _company_id: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      send_technical_call_to_route: {
        Args: {
          _address: string
          _cep: string
          _city: string
          _client: string
          _company_id: string
          _date: string
          _driver_id: string
          _neighborhood: string
          _observation: string
          _os_id: string
          _os_numero: string
          _payment_method_id: string
          _period: Database["public"]["Enums"]["period_type"]
          _vehicle_id: string
        }
        Returns: string
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
    }
    Enums: {
      app_role: "admin" | "user" | "motorista" | "comercial" | "expedicao"
      period_type: "MANHA" | "TARDE"
      status_type: "ENTREGUE" | "NAO_ENTREGUE"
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
    Enums: {
      app_role: ["admin", "user", "motorista", "comercial", "expedicao"],
      period_type: ["MANHA", "TARDE"],
      status_type: ["ENTREGUE", "NAO_ENTREGUE"],
    },
  },
} as const
