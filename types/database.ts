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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      analytics: {
        Row: {
          created_at: string | null
          id: string
          month: number
          total_jobs: number | null
          total_revenue: number | null
          updated_at: string | null
          user_id: string
          workshop_id: string
          year: number
        }
        Insert: {
          created_at?: string | null
          id?: string
          month: number
          total_jobs?: number | null
          total_revenue?: number | null
          updated_at?: string | null
          user_id: string
          workshop_id: string
          year: number
        }
        Update: {
          created_at?: string | null
          id?: string
          month?: number
          total_jobs?: number | null
          total_revenue?: number | null
          updated_at?: string | null
          user_id?: string
          workshop_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "analytics_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analytics_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          created_at: string | null
          customer_name: string | null
          duration_minutes: number
          id: string
          notes: string | null
          proposed_date: string | null
          proposed_notes: string | null
          proposed_time: string | null
          quote_id: string | null
          scheduled_date: string
          scheduled_time: string | null
          service_type: string
          status: string
          updated_at: string | null
          user_id: string
          workshop_id: string
        }
        Insert: {
          created_at?: string | null
          customer_name?: string | null
          duration_minutes?: number
          id?: string
          notes?: string | null
          proposed_date?: string | null
          proposed_notes?: string | null
          proposed_time?: string | null
          quote_id?: string | null
          scheduled_date: string
          scheduled_time?: string | null
          service_type: string
          status?: string
          updated_at?: string | null
          user_id: string
          workshop_id: string
        }
        Update: {
          created_at?: string | null
          customer_name?: string | null
          duration_minutes?: number
          id?: string
          notes?: string | null
          proposed_date?: string | null
          proposed_notes?: string | null
          proposed_time?: string | null
          quote_id?: string | null
          scheduled_date?: string
          scheduled_time?: string | null
          service_type?: string
          status?: string
          updated_at?: string | null
          user_id?: string
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      blocked_slots: {
        Row: {
          created_at: string | null
          end_datetime: string
          id: string
          mechanic_id: string | null
          reason: string | null
          start_datetime: string
          updated_at: string | null
          workshop_id: string
        }
        Insert: {
          created_at?: string | null
          end_datetime: string
          id?: string
          mechanic_id?: string | null
          reason?: string | null
          start_datetime: string
          updated_at?: string | null
          workshop_id: string
        }
        Update: {
          created_at?: string | null
          end_datetime?: string
          id?: string
          mechanic_id?: string | null
          reason?: string | null
          start_datetime?: string
          updated_at?: string | null
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocked_slots_mechanic_id_fkey"
            columns: ["mechanic_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocked_slots_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      business_settings: {
        Row: {
          accent_color: string
          account_holder: string | null
          account_number: string | null
          address: string | null
          bank_name: string | null
          branch_code: string | null
          business_hours: string | null
          business_type: string | null
          callout_fee: number | null
          city: string | null
          company_name: string | null
          contact_email: string | null
          country: string | null
          created_at: string | null
          currency: string | null
          default_deposit_percent: number | null
          diagnostic_fee: number | null
          document_footer: string | null
          email_display_name: string | null
          email_from: string | null
          email_provider: string | null
          email_reply_to: string | null
          experience_tagline: string | null
          favicon_url: string | null
          heading_color: string | null
          hero_bg_color: string | null
          hero_text_color: string | null
          subtext_color: string | null
          footer_show_company_reg: boolean | null
          footer_show_email: boolean | null
          footer_show_social: boolean | null
          font_family: string | null
          hero_description: string | null
          hero_image_url: string | null
          hero_title: string | null
          home_page_content: Json | null
          hourly_rate: number | null
          logo_url: string | null
          nav_links: Json | null
          notification_email: boolean
          notification_push: boolean
          notification_whatsapp: boolean
          og_image_url: string | null
          phone: string | null
          primary_color: string
          primary_text_color: string | null
          registration_number: string | null
          region: string | null
          response_time: string | null
          secondary_text_color: string | null
          service_radius: string | null
          service_tagline: string | null
          site_name: string | null
          smtp_note: string | null
          smtp_host: string | null
          smtp_password: string | null
          smtp_port: number | null
          smtp_secure: boolean | null
          smtp_username: string | null
          admin_notification_email: string | null
          social_links: Json | null
          specializations: string[] | null
          terms_conditions: string | null
          updated_at: string | null
          vat_number: string | null
          whatsapp_auto_reply: string | null
          whatsapp_business_only: boolean
          whatsapp_number: string | null
          workshop_id: string
          years_experience: string | null
          store_enabled: boolean
          checkout_enabled: boolean
          payfast_active_mode: string
          is_vat_registered: boolean
          vat_rate_bps: number
          store_pickup_instructions: string | null
          store_return_policy: string | null
        }
        Insert: {
          accent_color?: string
          account_holder?: string | null
          account_number?: string | null
          address?: string | null
          bank_name?: string | null
          branch_code?: string | null
          business_hours?: string | null
          business_type?: string | null
          callout_fee?: number | null
          city?: string | null
          company_name?: string | null
          contact_email?: string | null
          country?: string | null
          created_at?: string | null
          currency?: string | null
          default_deposit_percent?: number | null
          diagnostic_fee?: number | null
          document_footer?: string | null
          email_display_name?: string | null
          email_from?: string | null
          email_provider?: string | null
          email_reply_to?: string | null
          experience_tagline?: string | null
          favicon_url?: string | null
          footer_show_company_reg?: boolean | null
          footer_show_email?: boolean | null
          footer_show_social?: boolean | null
          font_family?: string | null
          heading_color?: string | null
          hero_bg_color?: string | null
          hero_text_color?: string | null
          hero_description?: string | null
          subtext_color?: string | null
          hero_image_url?: string | null
          hero_title?: string | null
          home_page_content?: Json | null
          hourly_rate?: number | null
          logo_url?: string | null
          nav_links?: Json | null
          notification_email?: boolean
          notification_push?: boolean
          notification_whatsapp?: boolean
          og_image_url?: string | null
          phone?: string | null
          primary_color?: string
          primary_text_color?: string | null
          registration_number?: string | null
          region?: string | null
          response_time?: string | null
          secondary_text_color?: string | null
          service_radius?: string | null
          service_tagline?: string | null
          site_name?: string | null
          smtp_note?: string | null
          smtp_host?: string | null
          smtp_password?: string | null
          smtp_port?: number | null
          smtp_secure?: boolean | null
          smtp_username?: string | null
          admin_notification_email?: string | null
          social_links?: Json | null
          specializations?: string[] | null
          terms_conditions?: string | null
          updated_at?: string | null
          vat_number?: string | null
          whatsapp_auto_reply?: string | null
          whatsapp_business_only?: boolean
          whatsapp_number?: string | null
          workshop_id?: string
          years_experience?: string | null
          store_enabled?: boolean
          checkout_enabled?: boolean
          payfast_active_mode?: string
          is_vat_registered?: boolean
          vat_rate_bps?: number
          store_pickup_instructions?: string | null
          store_return_policy?: string | null
        }
        Update: {
          accent_color?: string
          account_holder?: string | null
          account_number?: string | null
          address?: string | null
          bank_name?: string | null
          branch_code?: string | null
          business_hours?: string | null
          business_type?: string | null
          callout_fee?: number | null
          city?: string | null
          company_name?: string | null
          contact_email?: string | null
          country?: string | null
          created_at?: string | null
          currency?: string | null
          default_deposit_percent?: number | null
          diagnostic_fee?: number | null
          document_footer?: string | null
          email_display_name?: string | null
          email_reply_to?: string | null
          experience_tagline?: string | null
          favicon_url?: string | null
          footer_show_company_reg?: boolean | null
          footer_show_email?: boolean | null
          footer_show_social?: boolean | null
          font_family?: string | null
          heading_color?: string | null
          hero_bg_color?: string | null
          hero_text_color?: string | null
          hero_description?: string | null
          subtext_color?: string | null
          hero_image_url?: string | null
          hero_title?: string | null
          home_page_content?: Json | null
          hourly_rate?: number | null
          logo_url?: string | null
          nav_links?: Json | null
          notification_email?: boolean
          notification_push?: boolean
          notification_whatsapp?: boolean
          og_image_url?: string | null
          phone?: string | null
          primary_color?: string
          primary_text_color?: string | null
          registration_number?: string | null
          region?: string | null
          response_time?: string | null
          secondary_text_color?: string | null
          service_radius?: string | null
          service_tagline?: string | null
          site_name?: string | null
          smtp_note?: string | null
          smtp_host?: string | null
          smtp_password?: string | null
          smtp_port?: number | null
          smtp_secure?: boolean | null
          smtp_username?: string | null
          admin_notification_email?: string | null
          social_links?: Json | null
          specializations?: string[] | null
          terms_conditions?: string | null
          updated_at?: string | null
          vat_number?: string | null
          whatsapp_auto_reply?: string | null
          whatsapp_business_only?: boolean
          whatsapp_number?: string | null
          workshop_id?: string
          years_experience?: string | null
          store_enabled?: boolean
          checkout_enabled?: boolean
          payfast_active_mode?: string
          is_vat_registered?: boolean
          vat_rate_bps?: number
          store_pickup_instructions?: string | null
          store_return_policy?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "business_settings_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: true
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string | null
          display_order: number | null
          icon_name: string
          id: string
          name: string
          slug: string
          workshop_id: string
        }
        Insert: {
          created_at?: string | null
          display_order?: number | null
          icon_name?: string
          id?: string
          name: string
          slug: string
          workshop_id: string
        }
        Update: {
          created_at?: string | null
          display_order?: number | null
          icon_name?: string
          id?: string
          name?: string
          slug?: string
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      email_logs: {
        Row: {
          created_at: string | null
          error_message: string | null
          from_display: string | null
          id: string
          metadata: Json | null
          status: string
          subject: string
          template_key: string
          to_email: string
          workshop_id: string | null
        }
        Insert: {
          created_at?: string | null
          error_message?: string | null
          from_display?: string | null
          id?: string
          metadata?: Json | null
          status?: string
          subject: string
          template_key: string
          to_email: string
          workshop_id?: string | null
        }
        Update: {
          created_at?: string | null
          error_message?: string | null
          from_display?: string | null
          id?: string
          metadata?: Json | null
          status?: string
          subject?: string
          template_key?: string
          to_email?: string
          workshop_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_logs_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      email_templates: {
        Row: {
          created_at: string | null
          html_body: string
          id: string
          is_default: boolean | null
          subject: string
          template_key: string
          text_body: string | null
          updated_at: string | null
          workshop_id: string | null
        }
        Insert: {
          created_at?: string | null
          html_body: string
          id?: string
          is_default?: boolean | null
          subject: string
          template_key: string
          text_body?: string | null
          updated_at?: string | null
          workshop_id?: string | null
        }
        Update: {
          created_at?: string | null
          html_body?: string
          id?: string
          is_default?: boolean | null
          subject?: string
          template_key?: string
          text_body?: string | null
          updated_at?: string | null
          workshop_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_templates_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          category: string
          created_at: string | null
          deleted_at: string | null
          description: string | null
          expense_date: string
          id: string
          updated_at: string | null
          user_id: string
          workshop_id: string
        }
        Insert: {
          amount: number
          category: string
          created_at?: string | null
          deleted_at?: string | null
          description?: string | null
          expense_date?: string
          id?: string
          updated_at?: string | null
          user_id: string
          workshop_id: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string | null
          deleted_at?: string | null
          description?: string | null
          expense_date?: string
          id?: string
          updated_at?: string | null
          user_id?: string
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      faqs: {
        Row: {
          answer: string
          category: string | null
          created_at: string | null
          display_order: number | null
          id: string
          is_active: boolean
          question: string
          updated_at: string | null
          workshop_id: string | null
        }
        Insert: {
          answer: string
          category?: string | null
          created_at?: string | null
          display_order?: number | null
          id?: string
          is_active?: boolean
          question: string
          updated_at?: string | null
          workshop_id?: string | null
        }
        Update: {
          answer?: string
          category?: string | null
          created_at?: string | null
          display_order?: number | null
          id?: string
          is_active?: boolean
          question?: string
          updated_at?: string | null
          workshop_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "faqs_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          created_at: string | null
          customer_email: string | null
          customer_name: string
          customer_phone: string | null
          deleted_at: string | null
          description: string | null
          discount_percent: number
          id: string
          invoice_number: string | null
          line_items: Json
          notes: string | null
          payment_method: string | null
          pdf_url: string | null
          quote_id: string | null
          service_type: string | null
          status: string | null
          subtotal: number
          total: number
          updated_at: string | null
          user_id: string
          vehicle_make: string | null
          vehicle_model: string | null
          vehicle_year: number | null
          workshop_id: string
        }
        Insert: {
          created_at?: string | null
          customer_email?: string | null
          customer_name: string
          customer_phone?: string | null
          deleted_at?: string | null
          description?: string | null
          discount_percent?: number
          id?: string
          invoice_number?: string | null
          line_items?: Json
          notes?: string | null
          payment_method?: string | null
          pdf_url?: string | null
          quote_id?: string | null
          service_type?: string | null
          status?: string | null
          subtotal?: number
          total?: number
          updated_at?: string | null
          user_id: string
          vehicle_make?: string | null
          vehicle_model?: string | null
          vehicle_year?: number | null
          workshop_id: string
        }
        Update: {
          created_at?: string | null
          customer_email?: string | null
          customer_name?: string
          customer_phone?: string | null
          deleted_at?: string | null
          description?: string | null
          discount_percent?: number
          id?: string
          invoice_number?: string | null
          line_items?: Json
          notes?: string | null
          payment_method?: string | null
          pdf_url?: string | null
          quote_id?: string | null
          service_type?: string | null
          status?: string | null
          subtotal?: number
          total?: number
          updated_at?: string | null
          user_id?: string
          vehicle_make?: string | null
          vehicle_model?: string | null
          vehicle_year?: number | null
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          created_at: string | null
          email: string | null
          id: string
          name: string | null
          notes: string | null
          phone: string | null
          status: string | null
          vehicle_details: string | null
          workshop_id: string
        }
        Insert: {
          created_at?: string | null
          email?: string | null
          id?: string
          name?: string | null
          notes?: string | null
          phone?: string | null
          status?: string | null
          vehicle_details?: string | null
          workshop_id: string
        }
        Update: {
          created_at?: string | null
          email?: string | null
          id?: string
          name?: string | null
          notes?: string | null
          phone?: string | null
          status?: string | null
          vehicle_details?: string | null
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string | null
          id: string
          is_read: boolean
          message: string | null
          reference_id: string | null
          title: string
          type: string
          user_id: string | null
          workshop_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          is_read?: boolean
          message?: string | null
          reference_id?: string | null
          title: string
          type: string
          user_id?: string | null
          workshop_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          is_read?: boolean
          message?: string | null
          reference_id?: string | null
          title?: string
          type?: string
          user_id?: string | null
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          alternate_phone: string | null
          client_status: string | null
          created_at: string | null
          full_name: string | null
          id: string
          internal_notes: string | null
          notification_appointments_email: boolean | null
          notification_marketing: boolean | null
          notification_quotes_whatsapp: boolean | null
          onboarding_completed: boolean
          phone: string | null
          physical_address: string | null
          prefers_whatsapp: boolean | null
          role: string
          service_reminders_opt_in: boolean | null
          updated_at: string | null
          whatsapp_number: string | null
          workshop_id: string | null
        }
        Insert: {
          alternate_phone?: string | null
          client_status?: string | null
          created_at?: string | null
          full_name?: string | null
          id: string
          internal_notes?: string | null
          notification_appointments_email?: boolean | null
          notification_marketing?: boolean | null
          notification_quotes_whatsapp?: boolean | null
          onboarding_completed?: boolean
          phone?: string | null
          physical_address?: string | null
          prefers_whatsapp?: boolean | null
          role?: string
          service_reminders_opt_in?: boolean | null
          updated_at?: string | null
          whatsapp_number?: string | null
          workshop_id?: string | null
        }
        Update: {
          alternate_phone?: string | null
          client_status?: string | null
          created_at?: string | null
          full_name?: string | null
          id?: string
          internal_notes?: string | null
          notification_appointments_email?: boolean | null
          notification_marketing?: boolean | null
          notification_quotes_whatsapp?: boolean | null
          onboarding_completed?: boolean
          phone?: string | null
          physical_address?: string | null
          prefers_whatsapp?: boolean | null
          role?: string
          service_reminders_opt_in?: boolean | null
          updated_at?: string | null
          whatsapp_number?: string | null
          workshop_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      quotes: {
        Row: {
          created_at: string | null
          customer_email: string | null
          customer_name: string
          customer_phone: string
          deleted_at: string | null
          deposit_amount: number | null
          deposit_percent: number | null
          description: string
          discount_percent: number
          estimated_quote: number | null
          expiry_date: string | null
          id: string
          quote_token: string | null
          line_items: Json
          notes: string | null
          pdf_url: string | null
          quote_number: string | null
          service_type: string | null
          source: string | null
          status: string | null
          subtotal: number
          total: number
          updated_at: string | null
          user_id: string | null
          vehicle_make: string | null
          vehicle_model: string | null
          vehicle_year: number | null
          whatsapp_message_id: string | null
          whatsapp_sent_at: string | null
          workshop_id: string
        }
        Insert: {
          created_at?: string | null
          customer_email?: string | null
          customer_name: string
          customer_phone: string
          deleted_at?: string | null
          deposit_amount?: number | null
          deposit_percent?: number | null
          description: string
          discount_percent?: number
          estimated_quote?: number | null
          expiry_date?: string | null
          id?: string
          quote_token?: string | null
          line_items?: Json
          notes?: string | null
          pdf_url?: string | null
          quote_number?: string | null
          service_type?: string | null
          source?: string | null
          status?: string | null
          subtotal?: number
          total?: number
          updated_at?: string | null
          user_id?: string | null
          vehicle_make?: string | null
          vehicle_model?: string | null
          vehicle_year?: number | null
          whatsapp_message_id?: string | null
          whatsapp_sent_at?: string | null
          workshop_id: string
        }
        Update: {
          created_at?: string | null
          customer_email?: string | null
          customer_name?: string
          customer_phone?: string
          deleted_at?: string | null
          deposit_amount?: number | null
          deposit_percent?: number | null
          description?: string
          discount_percent?: number
          estimated_quote?: number | null
          expiry_date?: string | null
          id?: string
          quote_token?: string | null
          line_items?: Json
          notes?: string | null
          pdf_url?: string | null
          quote_number?: string | null
          service_type?: string | null
          source?: string | null
          status?: string | null
          subtotal?: number
          total?: number
          updated_at?: string | null
          user_id?: string | null
          vehicle_make?: string | null
          vehicle_model?: string | null
          vehicle_year?: number | null
          whatsapp_message_id?: string | null
          whatsapp_sent_at?: string | null
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quotes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      receipts: {
        Row: {
          amount_paid: number
          created_at: string | null
          customer_name: string | null
          deleted_at: string | null
          id: string
          invoice_number: string | null
          job_date: string
          notes: string | null
          payment_method: string | null
          quote_id: string | null
          source: string | null
          updated_at: string | null
          user_id: string
          workshop_id: string
        }
        Insert: {
          amount_paid: number
          created_at?: string | null
          customer_name?: string | null
          deleted_at?: string | null
          id?: string
          invoice_number?: string | null
          job_date: string
          notes?: string | null
          payment_method?: string | null
          quote_id?: string | null
          source?: string | null
          updated_at?: string | null
          user_id: string
          workshop_id: string
        }
        Update: {
          amount_paid?: number
          created_at?: string | null
          customer_name?: string | null
          deleted_at?: string | null
          id?: string
          invoice_number?: string | null
          job_date?: string
          notes?: string | null
          payment_method?: string | null
          quote_id?: string | null
          source?: string | null
          updated_at?: string | null
          user_id?: string
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "receipts_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receipts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receipts_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          approved_at: string | null
          comment: string | null
          created_at: string | null
          customer_email: string | null
          customer_name: string
          deleted_at: string | null
          id: string
          moderation_notes: string | null
          quote_id: string | null
          rating: number
          status: string | null
          updated_at: string | null
          user_id: string
          workshop_id: string
        }
        Insert: {
          approved_at?: string | null
          comment?: string | null
          created_at?: string | null
          customer_email?: string | null
          customer_name: string
          deleted_at?: string | null
          id?: string
          moderation_notes?: string | null
          quote_id?: string | null
          rating: number
          status?: string | null
          updated_at?: string | null
          user_id: string
          workshop_id: string
        }
        Update: {
          approved_at?: string | null
          comment?: string | null
          created_at?: string | null
          customer_email?: string | null
          customer_name?: string
          deleted_at?: string | null
          id?: string
          moderation_notes?: string | null
          quote_id?: string | null
          rating?: number
          status?: string | null
          updated_at?: string | null
          user_id?: string
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      seo_locations: {
        Row: {
          city: string
          content_body: string
          created_at: string
          h1_heading: string
          id: string
          is_active: boolean | null
          meta_description: string
          meta_title: string
          province: string
          suburb: string
          updated_at: string
          workshop_id: string
        }
        Insert: {
          city: string
          content_body: string
          created_at?: string
          h1_heading: string
          id?: string
          is_active?: boolean | null
          meta_description: string
          meta_title: string
          province: string
          suburb: string
          updated_at?: string
          workshop_id: string
        }
        Update: {
          city?: string
          content_body?: string
          created_at?: string
          h1_heading?: string
          id?: string
          is_active?: boolean | null
          meta_description?: string
          meta_title?: string
          province?: string
          suburb?: string
          updated_at?: string
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "seo_locations_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      seo_registry: {
        Row: {
          city: string | null
          created_at: string
          h1_heading: string | null
          id: string
          is_active: boolean | null
          meta_description: string
          meta_keywords: string | null
          meta_title: string
          page_type: string
          path_url: string
          province: string | null
          suburb: string | null
          updated_at: string
          workshop_id: string | null
        }
        Insert: {
          city?: string | null
          created_at?: string
          h1_heading?: string | null
          id?: string
          is_active?: boolean | null
          meta_description: string
          meta_keywords?: string | null
          meta_title: string
          page_type: string
          path_url: string
          province?: string | null
          suburb?: string | null
          updated_at?: string
          workshop_id?: string | null
        }
        Update: {
          city?: string | null
          created_at?: string
          h1_heading?: string | null
          id?: string
          is_active?: boolean | null
          meta_description?: string
          meta_keywords?: string | null
          meta_title?: string
          page_type?: string
          path_url?: string
          province?: string | null
          suburb?: string | null
          updated_at?: string
          workshop_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "seo_registry_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          base_price: number | null
          category: string | null
          category_id: string | null
          created_at: string | null
          description: string | null
          id: string
          image_url: string | null
          is_active: boolean | null
          name: string
          updated_at: string | null
          user_id: string
          workshop_id: string
        }
        Insert: {
          base_price?: number | null
          category?: string | null
          category_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean | null
          name: string
          updated_at?: string | null
          user_id: string
          workshop_id: string
        }
        Update: {
          base_price?: number | null
          category?: string | null
          category_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean | null
          name?: string
          updated_at?: string | null
          user_id?: string
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "services_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "services_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "services_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicles: {
        Row: {
          created_at: string | null
          id: string
          license_plate: string | null
          make: string
          mileage: string | null
          model: string
          updated_at: string | null
          user_id: string
          workshop_id: string
          year: number
        }
        Insert: {
          created_at?: string | null
          id?: string
          license_plate?: string | null
          make: string
          mileage?: string | null
          model: string
          updated_at?: string | null
          user_id: string
          workshop_id: string
          year: number
        }
        Update: {
          created_at?: string | null
          id?: string
          license_plate?: string | null
          make?: string
          mileage?: string | null
          model?: string
          updated_at?: string | null
          user_id?: string
          workshop_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicles_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      work_order_events: {
        Row: {
          created_at: string | null
          created_by: string | null
          event_type: string
          id: string
          new_status: string | null
          notes: string | null
          old_status: string | null
          work_order_id: string
          workshop_id: string
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          event_type: string
          id?: string
          new_status?: string | null
          notes?: string | null
          old_status?: string | null
          work_order_id: string
          workshop_id: string
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          event_type?: string
          id?: string
          new_status?: string | null
          notes?: string | null
          old_status?: string | null
          work_order_id?: string
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_order_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_events_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_events_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      work_orders: {
        Row: {
          additional_work_items: Json
          additional_work_total: number
          appointment_id: string | null
          client_visible_notes: string | null
          completed_at: string | null
          created_at: string | null
          id: string
          mechanic_notes: string | null
          quote_id: string
          revision_approved: boolean | null
          revision_responded_at: string | null
          started_at: string | null
          status: string
          updated_at: string | null
          workshop_id: string
        }
        Insert: {
          additional_work_items?: Json
          additional_work_total?: number
          appointment_id?: string | null
          client_visible_notes?: string | null
          completed_at?: string | null
          created_at?: string | null
          id?: string
          mechanic_notes?: string | null
          quote_id: string
          revision_approved?: boolean | null
          revision_responded_at?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string | null
          workshop_id: string
        }
        Update: {
          additional_work_items?: Json
          additional_work_total?: number
          appointment_id?: string | null
          client_visible_notes?: string | null
          completed_at?: string | null
          created_at?: string | null
          id?: string
          mechanic_notes?: string | null
          quote_id?: string
          revision_approved?: boolean | null
          revision_responded_at?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string | null
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_orders_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      working_hours: {
        Row: {
          created_at: string | null
          day_of_week: number
          end_time: string
          id: string
          is_active: boolean
          start_time: string
          updated_at: string | null
          workshop_id: string
        }
        Insert: {
          created_at?: string | null
          day_of_week: number
          end_time: string
          id?: string
          is_active?: boolean
          start_time: string
          updated_at?: string | null
          workshop_id: string
        }
        Update: {
          created_at?: string | null
          day_of_week?: number
          end_time?: string
          id?: string
          is_active?: boolean
          start_time?: string
          updated_at?: string | null
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "working_hours_new_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      workshops: {
        Row: {
          billing_status: string
          contact_email: string | null
          contact_phone: string | null
          created_at: string | null
          domain: string | null
          id: string
          name: string
          owner_id: string
          slug: string
          status: string
          suspended_at: string | null
          suspension_reason: string | null
          updated_at: string | null
        }
        Insert: {
          billing_status?: string
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string | null
          domain?: string | null
          id?: string
          name: string
          owner_id: string
          slug: string
          status?: string
          suspended_at?: string | null
          suspension_reason?: string | null
          updated_at?: string | null
        }
        Update: {
          billing_status?: string
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string | null
          domain?: string | null
          id?: string
          name?: string
          owner_id?: string
          slug?: string
          status?: string
          suspended_at?: string | null
          suspension_reason?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      store_inventory_events: {
        Row: {
          actor_user_id: string | null
          created_at: string
          delta: number
          id: string
          new_stock_qty: number
          order_id: string | null
          previous_stock_qty: number
          product_id: string
          reason: string
          workshop_id: string
        }
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          delta: number
          id?: string
          new_stock_qty: number
          order_id?: string | null
          previous_stock_qty: number
          product_id: string
          reason: string
          workshop_id: string
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          delta?: number
          id?: string
          new_stock_qty?: number
          order_id?: string | null
          previous_stock_qty?: number
          product_id?: string
          reason?: string
          workshop_id?: string
        }
        Relationships: []
      }
      store_notification_outbox: {
        Row: {
          attempt_count: number
          created_at: string
          dedupe_key: string
          event_type: string
          id: string
          last_error: string | null
          next_attempt_at: string | null
          order_id: string
          recipient_email: string
          sent_at: string | null
          status: string
          updated_at: string
          workshop_id: string
        }
        Insert: {
          attempt_count?: number
          created_at?: string
          dedupe_key: string
          event_type: string
          id?: string
          last_error?: string | null
          next_attempt_at?: string | null
          order_id: string
          recipient_email: string
          sent_at?: string | null
          status?: string
          updated_at?: string
          workshop_id: string
        }
        Update: {
          attempt_count?: number
          created_at?: string
          dedupe_key?: string
          event_type?: string
          id?: string
          last_error?: string | null
          next_attempt_at?: string | null
          order_id?: string
          recipient_email?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
          workshop_id?: string
        }
        Relationships: []
      }
      store_order_events: {
        Row: {
          actor_user_id: string | null
          created_at: string
          event_type: string
          from_status: string | null
          id: string
          metadata: Json
          note: string | null
          order_id: string
          to_status: string | null
          workshop_id: string
        }
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          event_type: string
          from_status?: string | null
          id?: string
          metadata?: Json
          note?: string | null
          order_id: string
          to_status?: string | null
          workshop_id: string
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          event_type?: string
          from_status?: string | null
          id?: string
          metadata?: Json
          note?: string | null
          order_id?: string
          to_status?: string | null
          workshop_id?: string
        }
        Relationships: []
      }
      store_order_items: {
        Row: {
          fitment_snapshot: string | null
          id: string
          line_total_cents: number
          name_snapshot: string
          order_id: string
          product_id: string
          quantity: number
          sku_snapshot: string
          unit_price_cents: number
          workshop_id: string
        }
        Insert: {
          fitment_snapshot?: string | null
          id?: string
          line_total_cents: number
          name_snapshot: string
          order_id: string
          product_id: string
          quantity: number
          sku_snapshot: string
          unit_price_cents: number
          workshop_id: string
        }
        Update: {
          fitment_snapshot?: string | null
          id?: string
          line_total_cents?: number
          name_snapshot?: string
          order_id?: string
          product_id?: string
          quantity?: number
          sku_snapshot?: string
          unit_price_cents?: number
          workshop_id?: string
        }
        Relationships: []
      }
      store_orders: {
        Row: {
          admin_notes: string | null
          attention_reason: string | null
          cancellation_reason: string | null
          cancelled_at: string | null
          checkout_idempotency_key: string
          checkout_request_hash: string
          created_at: string
          currency: string
          customer_email: string
          customer_name: string
          customer_note: string | null
          customer_phone: string
          customer_profile_id: string | null
          fulfillment_status: string
          gateway_payment_id: string | null
          gateway_provider: string
          gateway_status: string | null
          guest_access_token_hash: string
          id: string
          is_vat_registered: boolean
          needs_admin_attention: boolean
          offline_refund_cents: number
          order_number: string
          order_kind: string
          paid_at: string | null
          payment_status: string
          picked_up_at: string | null
          pickup_address: string
          pickup_business_hours: string
          pickup_instructions: string
          pickup_workshop_name: string
          ready_for_pickup_at: string | null
          resolution_status: string
          subtotal_cents: number
          total_cents: number
          updated_at: string
          vat_included_cents: number
          vat_number_snapshot: string | null
          vat_rate_bps: number
          version: number
          workshop_id: string
        }
        Insert: {
          admin_notes?: string | null
          attention_reason?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          checkout_idempotency_key: string
          checkout_request_hash: string
          created_at?: string
          currency?: string
          customer_email: string
          customer_name: string
          customer_note?: string | null
          customer_phone: string
          customer_profile_id?: string | null
          fulfillment_status?: string
          gateway_payment_id?: string | null
          gateway_provider?: string
          gateway_status?: string | null
          guest_access_token_hash: string
          id?: string
          is_vat_registered: boolean
          needs_admin_attention?: boolean
          offline_refund_cents?: number
          order_number: string
          order_kind?: string
          paid_at?: string | null
          payment_status?: string
          picked_up_at?: string | null
          pickup_address: string
          pickup_business_hours: string
          pickup_instructions: string
          pickup_workshop_name: string
          ready_for_pickup_at?: string | null
          resolution_status?: string
          subtotal_cents: number
          total_cents: number
          updated_at?: string
          vat_included_cents: number
          vat_number_snapshot?: string | null
          vat_rate_bps: number
          version?: number
          workshop_id: string
        }
        Update: {
          admin_notes?: string | null
          attention_reason?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          checkout_idempotency_key?: string
          checkout_request_hash?: string
          created_at?: string
          currency?: string
          customer_email?: string
          customer_name?: string
          customer_note?: string | null
          customer_phone?: string
          customer_profile_id?: string | null
          fulfillment_status?: string
          gateway_payment_id?: string | null
          gateway_provider?: string
          gateway_status?: string | null
          guest_access_token_hash?: string
          id?: string
          is_vat_registered?: boolean
          needs_admin_attention?: boolean
          offline_refund_cents?: number
          order_number?: string
          order_kind?: string
          paid_at?: string | null
          payment_status?: string
          picked_up_at?: string | null
          pickup_address?: string
          pickup_business_hours?: string
          pickup_instructions?: string
          pickup_workshop_name?: string
          ready_for_pickup_at?: string | null
          resolution_status?: string
          subtotal_cents?: number
          total_cents?: number
          updated_at?: string
          vat_included_cents?: number
          vat_number_snapshot?: string | null
          vat_rate_bps?: number
          version?: number
          workshop_id?: string
        }
        Relationships: []
      }
      store_payment_attempts: {
        Row: {
          amount_cents: number
          config_version: number
          created_at: string
          expires_at: string
          gateway_payment_id: string | null
          id: string
          m_payment_id: string
          mode: string
          order_id: string
          payment_config_id: string
          provider: string
          status: string
          updated_at: string
          workshop_id: string
        }
        Insert: {
          amount_cents: number
          config_version: number
          created_at?: string
          expires_at: string
          gateway_payment_id?: string | null
          id?: string
          m_payment_id: string
          mode: string
          order_id: string
          payment_config_id: string
          provider?: string
          status?: string
          updated_at?: string
          workshop_id: string
        }
        Update: {
          amount_cents?: number
          config_version?: number
          created_at?: string
          expires_at?: string
          gateway_payment_id?: string | null
          id?: string
          m_payment_id?: string
          mode?: string
          order_id?: string
          payment_config_id?: string
          provider?: string
          status?: string
          updated_at?: string
          workshop_id?: string
        }
        Relationships: []
      }
      store_payment_events: {
        Row: {
          amount_fee_cents: number | null
          amount_gross_cents: number | null
          amount_net_cents: number | null
          attempt_id: string | null
          error_code: string | null
          event_fingerprint: string
          id: string
          merchant_id: string
          order_id: string | null
          payload_sha256: string
          payment_status: string
          pf_payment_id: string
          processed_at: string | null
          processing_outcome: string
          provider: string
          received_at: string
          sanitized_payload: Json
          server_confirmed: boolean
          signature_verified: boolean
          source_verified: boolean
          workshop_id: string
        }
        Insert: {
          amount_fee_cents?: number | null
          amount_gross_cents?: number | null
          amount_net_cents?: number | null
          attempt_id?: string | null
          error_code?: string | null
          event_fingerprint: string
          id?: string
          merchant_id: string
          order_id?: string | null
          payload_sha256: string
          payment_status: string
          pf_payment_id: string
          processed_at?: string | null
          processing_outcome?: string
          provider?: string
          received_at?: string
          sanitized_payload?: Json
          server_confirmed?: boolean
          signature_verified?: boolean
          source_verified?: boolean
          workshop_id: string
        }
        Update: {
          amount_fee_cents?: number | null
          amount_gross_cents?: number | null
          amount_net_cents?: number | null
          attempt_id?: string | null
          error_code?: string | null
          event_fingerprint?: string
          id?: string
          merchant_id?: string
          order_id?: string | null
          payload_sha256?: string
          payment_status?: string
          pf_payment_id?: string
          processed_at?: string | null
          processing_outcome?: string
          provider?: string
          received_at?: string
          sanitized_payload?: Json
          server_confirmed?: boolean
          signature_verified?: boolean
          source_verified?: boolean
          workshop_id?: string
        }
        Relationships: []
      }
      store_products: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string | null
          fitment_notes: string | null
          id: string
          image_url: string | null
          is_active: boolean
          is_featured: boolean
          low_stock_threshold: number
          name: string
          price_cents: number
          sku: string
          slug: string
          stock_qty: number
          updated_at: string
          updated_by: string | null
          workshop_id: string
        }
        Insert: {
          category: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          fitment_notes?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          is_featured?: boolean
          low_stock_threshold?: number
          name: string
          price_cents: number
          sku: string
          slug: string
          stock_qty?: number
          updated_at?: string
          updated_by?: string | null
          workshop_id: string
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          fitment_notes?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          is_featured?: boolean
          low_stock_threshold?: number
          name?: string
          price_cents?: number
          sku?: string
          slug?: string
          stock_qty?: number
          updated_at?: string
          updated_by?: string | null
          workshop_id?: string
        }
        Relationships: []
      }
      store_workshop_counters: {
        Row: {
          last_order_number: number
          updated_at: string
          workshop_id: string
        }
        Insert: {
          last_order_number?: number
          updated_at?: string
          workshop_id: string
        }
        Update: {
          last_order_number?: number
          updated_at?: string
          workshop_id?: string
        }
        Relationships: []
      }
      workshop_payment_configs: {
        Row: {
          config_version: number
          created_at: string
          encrypted_merchant_key: string
          encrypted_passphrase: string
          id: string
          merchant_id: string
          mode: string
          provider: string
          updated_at: string
          verified_at: string | null
          verified_by: string | null
          verified_order_id: string | null
          workshop_id: string
        }
        Insert: {
          config_version?: number
          created_at?: string
          encrypted_merchant_key: string
          encrypted_passphrase: string
          id?: string
          merchant_id: string
          mode: string
          provider?: string
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
          verified_order_id?: string | null
          workshop_id: string
        }
        Update: {
          config_version?: number
          created_at?: string
          encrypted_merchant_key?: string
          encrypted_passphrase?: string
          id?: string
          merchant_id?: string
          mode?: string
          provider?: string
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
          verified_order_id?: string | null
          workshop_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      public_business_settings: {
        Row: {
          accent_color: string
          address: string | null
          business_hours: string | null
          business_type: string | null
          callout_fee: number | null
          city: string | null
          company_name: string | null
          contact_email: string | null
          country: string | null
          created_at: string | null
          currency: string | null
          default_deposit_percent: number | null
          diagnostic_fee: number | null
          document_footer: string | null
          email_display_name: string | null
          email_reply_to: string | null
          experience_tagline: string | null
          favicon_url: string | null
          font_family: string | null
          footer_show_company_reg: boolean | null
          footer_show_email: boolean | null
          footer_show_social: boolean | null
          heading_color: string | null
          hero_bg_color: string | null
          hero_description: string | null
          hero_image_url: string | null
          hero_text_color: string | null
          hero_title: string | null
          home_page_content: Json | null
          hourly_rate: number | null
          logo_url: string | null
          nav_links: Json | null
          notification_email: boolean
          notification_push: boolean
          notification_whatsapp: boolean
          og_image_url: string | null
          phone: string | null
          primary_color: string
          primary_text_color: string | null
          registration_number: string | null
          region: string | null
          response_time: string | null
          secondary_text_color: string | null
          service_radius: string | null
          service_tagline: string | null
          site_name: string | null
          smtp_note: string | null
          social_links: Json | null
          specializations: string[] | null
          subtext_color: string | null
          terms_conditions: string | null
          updated_at: string | null
          vat_number: string | null
          whatsapp_auto_reply: string | null
          whatsapp_business_only: boolean
          whatsapp_number: string | null
          workshop_id: string
          years_experience: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      cleanup_old_notifications: { Args: never; Returns: undefined }
      current_user_role: { Args: never; Returns: string }
      current_workshop_id: { Args: never; Returns: string }
      get_admin_ids: {
        Args: never
        Returns: {
          id: string
        }[]
      }
      is_admin: { Args: never; Returns: boolean }
      is_super_admin: { Args: never; Returns: boolean }
      notify_admins: {
        Args: {
          p_message?: string
          p_reference_id: string
          p_title: string
          p_type: string
        }
        Returns: undefined
      }
      notify_user: {
        Args: {
          p_message?: string
          p_reference_id: string
          p_title: string
          p_type: string
          p_user_id: string
        }
        Returns: undefined
      }
      adjust_store_product_stock: {
        Args: {
          p_actor_user_id: string | null
          p_delta: number
          p_expected_stock_qty: number | null
          p_product_id: string
          p_reason: string
          p_workshop_id: string
        }
        Returns: Json
      }
      claim_store_notification_outbox: {
        Args: {
          p_limit?: number
          p_max_attempts?: number
          p_order_id?: string | null
          p_stale_minutes?: number
          p_workshop_id?: string | null
        }
        Returns: Json
      }
      reconcile_store_order_payment: {
        Args: {
          p_action: string
          p_actor_user_id: string
          p_expected_version: number
          p_order_id: string
          p_payment_event_id: string | null
          p_reason: string
          p_workshop_id: string
        }
        Returns: Json
      }
      sweep_store_payment_expiry: {
        Args: {
          p_stale_minutes?: number
        }
        Returns: Json
      }
      create_payment_verification_checkout: {
        Args: {
          p_amount_cents: number
          p_guest_token_hash: string
          p_idempotency_key: string
          p_mode: string
          p_request_hash: string
          p_workshop_id: string
        }
        Returns: Json
      }
      cancel_store_order: {
        Args: {
          p_actor_user_id: string | null
          p_expected_version: number
          p_order_id: string
          p_reason: string
          p_workshop_id: string
        }
        Returns: Json
      }
      confirm_store_order_payment: {
        Args: {
          p_amount_gross_cents: number
          p_attempt_id: string
          p_event_fingerprint: string
          p_merchant_id: string
          p_payload_sha256: string
          p_payment_status: string
          p_pf_payment_id: string
          p_sanitized_payload: Json
          p_workshop_id: string
        }
        Returns: Json
      }
      create_store_checkout: {
        Args: {
          p_customer_email: string
          p_customer_name: string
          p_customer_note: string | null
          p_customer_phone: string
          p_guest_token_hash: string
          p_idempotency_key: string
          p_items: Json
          p_request_hash: string
          p_workshop_id: string
        }
        Returns: Json
      }
      mark_store_payment_review: {
        Args: {
          p_attempt_id: string
          p_event_id: string
          p_order_id: string
          p_reason: string
        }
        Returns: undefined
      }
      resolve_store_order_offline: {
        Args: {
          p_actor_user_id: string | null
          p_expected_version: number
          p_note: string
          p_offline_refund_cents: number
          p_order_id: string
          p_resolution_status: string
          p_workshop_id: string
        }
        Returns: Json
      }
      transition_store_order_fulfillment: {
        Args: {
          p_actor_user_id: string | null
          p_expected_version: number
          p_from: string
          p_note: string | null
          p_order_id: string
          p_to: string
          p_workshop_id: string
        }
        Returns: Json
      }
      v2_store_set_updated_at: { Args: never; Returns: unknown }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
