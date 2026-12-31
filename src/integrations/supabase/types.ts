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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      allowed_source_sites: {
        Row: {
          created_at: string
          domain: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          domain: string
          name: string
        }
        Update: {
          created_at?: string
          domain?: string
          name?: string
        }
        Relationships: []
      }
      ancestor_aliases: {
        Row: {
          alias: string
          ancestor_id: string
          context: string | null
          created_at: string
          id: string
          page: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          alias: string
          ancestor_id: string
          context?: string | null
          created_at?: string
          id?: string
          page?: string | null
          source: string
        }
        Update: {
          alias?: string
          ancestor_id?: string
          context?: string | null
          created_at?: string
          id?: string
          page?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "ancestor_aliases_ancestor_id_fkey"
            columns: ["ancestor_id"]
            isOneToOne: false
            referencedRelation: "ancestors"
            referencedColumns: ["id"]
          },
        ]
      }
      ancestors: {
        Row: {
          created_at: string
          created_from_claim_id: string | null
          id: string
          label: string | null
          name: string
          note: string | null
          qualifier: string | null
          village: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_from_claim_id?: string | null
          id?: string
          label?: never
          name: string
          note?: string | null
          qualifier?: string | null
          village?: string | null
        }
        Update: {
          created_at?: string
          created_from_claim_id?: string | null
          id?: string
          label?: never
          name?: string
          note?: string | null
          qualifier?: string | null
          village?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ancestors_created_from_claim_fkey"
            columns: ["created_from_claim_id"]
            isOneToOne: false
            referencedRelation: "lineage_claims"
            referencedColumns: ["id"]
          },
        ]
      }
      book_facts: {
        Row: {
          created_at: string
          family_id: string | null
          family_name_in_book: string
          id: string
          kind: string
          loaded_from: string
          printed_page: string | null
          quote: string
          reject_reason: string | null
          site_ref: Json | null
          source_document_id: string
          source_page_index: number | null
          status: string
          summary: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          family_id?: string | null
          family_name_in_book: string
          id?: string
          kind: string
          loaded_from: string
          printed_page?: string | null
          quote: string
          reject_reason?: string | null
          site_ref?: Json | null
          source_document_id: string
          source_page_index?: number | null
          status?: string
          summary: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          family_id?: string | null
          family_name_in_book?: string
          id?: string
          kind?: string
          loaded_from?: string
          printed_page?: string | null
          quote?: string
          reject_reason?: string | null
          site_ref?: Json | null
          source_document_id?: string
          source_page_index?: number | null
          status?: string
          summary?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "book_facts_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "book_facts_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "source_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      city_geocodes: {
        Row: {
          latitude: number
          location_key: string
          longitude: number
        }
        ComputedFields: never
        Insert: {
          latitude: number
          location_key: string
          longitude: number
        }
        Update: {
          latitude?: number
          location_key?: string
          longitude?: number
        }
        Relationships: []
      }
      conversation_reads: {
        Row: {
          conversation_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_reads_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_reads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_reports: {
        Row: {
          conversation_id: string
          created_at: string
          details: string
          id: string
          message_id: string | null
          reason: string
          reporter_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          details?: string
          id?: string
          message_id?: string | null
          reason: string
          reporter_id: string
          status?: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          details?: string
          id?: string
          message_id?: string | null
          reason?: string
          reporter_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_reports_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_reports_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          declined_at: string | null
          id: string
          initiator_id: string
          recipient_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          declined_at?: string | null
          id?: string
          initiator_id: string
          recipient_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          declined_at?: string | null
          id?: string
          initiator_id?: string
          recipient_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_initiator_id_fkey"
            columns: ["initiator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      families: {
        Row: {
          aliases: string[]
          canonical_key: string | null
          created_at: string
          id: string
          is_stub: boolean
          name: string
          slug: string
          stub_source_claim_id: string | null
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          canonical_key?: string | null
          created_at?: string
          id?: string
          is_stub?: boolean
          name: string
          slug: string
          stub_source_claim_id?: string | null
        }
        Update: {
          aliases?: string[]
          canonical_key?: string | null
          created_at?: string
          id?: string
          is_stub?: boolean
          name?: string
          slug?: string
          stub_source_claim_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "families_stub_source_claim_id_fkey"
            columns: ["stub_source_claim_id"]
            isOneToOne: false
            referencedRelation: "lineage_claims"
            referencedColumns: ["id"]
          },
        ]
      }
      family_aliases: {
        Row: {
          alias: string
          alias_key: string | null
          family_id: string
          source: string | null
        }
        ComputedFields: never
        Insert: {
          alias: string
          alias_key?: never
          family_id: string
          source?: string | null
        }
        Update: {
          alias?: string
          alias_key?: never
          family_id?: string
          source?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "family_aliases_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      family_details: {
        Row: {
          family_id: string
          home_village_sources: NonNullable<Json>
          home_villages: string[]
          parent_family_id: string | null
          parent_source_card_id: string | null
          progenitor: string
          region: string
          related_family_ids: string[]
          related_family_names: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          family_id: string
          home_village_sources?: NonNullable<Json>
          home_villages?: string[]
          parent_family_id?: string | null
          parent_source_card_id?: string | null
          progenitor?: string
          region?: string
          related_family_ids?: string[]
          related_family_names?: string[]
          updated_at?: string
        }
        Update: {
          family_id?: string
          home_village_sources?: NonNullable<Json>
          home_villages?: string[]
          parent_family_id?: string | null
          parent_source_card_id?: string | null
          progenitor?: string
          region?: string
          related_family_ids?: string[]
          related_family_names?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_details_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: true
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_details_parent_family_id_fkey"
            columns: ["parent_family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_details_parent_source_card_id_fkey"
            columns: ["parent_source_card_id"]
            isOneToOne: false
            referencedRelation: "surname_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      family_histories: {
        Row: {
          body: string
          created_at: string
          family_id: string
          id: string
          published: boolean
          title: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          family_id: string
          id?: string
          published?: boolean
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          family_id?: string
          id?: string
          published?: boolean
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_histories_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      family_history_sources: {
        Row: {
          history_id: string
          id: string
          pages: string | null
          source_id: string
        }
        ComputedFields: never
        Insert: {
          history_id: string
          id?: string
          pages?: string | null
          source_id: string
        }
        Update: {
          history_id?: string
          id?: string
          pages?: string | null
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_history_sources_history_id_fkey"
            columns: ["history_id"]
            isOneToOne: false
            referencedRelation: "family_histories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_history_sources_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "history_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      family_villages: {
        Row: {
          census: NonNullable<Json>
          census_confirmed: boolean | null
          created_at: string
          family_id: string
          id: string
          page: string | null
          site_name: string | null
          source: string
          village_id: string
        }
        ComputedFields: never
        Insert: {
          census?: NonNullable<Json>
          census_confirmed?: never
          created_at?: string
          family_id: string
          id?: string
          page?: string | null
          site_name?: string | null
          source: string
          village_id: string
        }
        Update: {
          census?: NonNullable<Json>
          census_confirmed?: never
          created_at?: string
          family_id?: string
          id?: string
          page?: string | null
          site_name?: string | null
          source?: string
          village_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_villages_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_villages_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
        ]
      }
      history_sources: {
        Row: {
          author_or_organization: string | null
          created_at: string
          id: string
          publication_year: number | null
          published: boolean
          title: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          author_or_organization?: string | null
          created_at?: string
          id?: string
          publication_year?: number | null
          published?: boolean
          title: string
          url?: string | null
        }
        Update: {
          author_or_organization?: string | null
          created_at?: string
          id?: string
          publication_year?: number | null
          published?: boolean
          title?: string
          url?: string | null
        }
        Relationships: []
      }
      lineage_claims: {
        Row: {
          checks: NonNullable<Json>
          created_at: string
          draft_key: string | null
          id: string
          object_ancestor_id: string | null
          object_family_id: string | null
          object_name: string | null
          origin: string
          page: string | null
          quote: string
          reason: string | null
          relation: string
          reviewed_at: string | null
          reviewed_by: string | null
          source_card_id: string | null
          source_document_id: string | null
          source_page_index: number | null
          status: string
          subject_ancestor_id: string | null
          subject_family_id: string | null
          subject_name: string | null
          lineage_claim_checks: Json | null
        }
        ComputedFields: "lineage_claim_checks"
        Insert: {
          checks?: NonNullable<Json>
          created_at?: string
          draft_key?: never
          id?: string
          object_ancestor_id?: string | null
          object_family_id?: string | null
          object_name?: string | null
          origin?: string
          page?: string | null
          quote: string
          reason?: string | null
          relation: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_card_id?: string | null
          source_document_id?: string | null
          source_page_index?: number | null
          status?: string
          subject_ancestor_id?: string | null
          subject_family_id?: string | null
          subject_name?: string | null
        }
        Update: {
          checks?: NonNullable<Json>
          created_at?: string
          draft_key?: never
          id?: string
          object_ancestor_id?: string | null
          object_family_id?: string | null
          object_name?: string | null
          origin?: string
          page?: string | null
          quote?: string
          reason?: string | null
          relation?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_card_id?: string | null
          source_document_id?: string | null
          source_page_index?: number | null
          status?: string
          subject_ancestor_id?: string | null
          subject_family_id?: string | null
          subject_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lineage_claims_object_ancestor_id_fkey"
            columns: ["object_ancestor_id"]
            isOneToOne: false
            referencedRelation: "ancestors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineage_claims_object_family_id_fkey"
            columns: ["object_family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineage_claims_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineage_claims_source_card_id_fkey"
            columns: ["source_card_id"]
            isOneToOne: false
            referencedRelation: "surname_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineage_claims_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "source_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineage_claims_subject_ancestor_id_fkey"
            columns: ["subject_ancestor_id"]
            isOneToOne: false
            referencedRelation: "ancestors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineage_claims_subject_family_id_fkey"
            columns: ["subject_family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      map_points: {
        Row: {
          city: string | null
          city_original: string | null
          consent_to_publish: boolean
          country: string
          country_original: string | null
          created_at: string
          family_id: string
          guest_delete_token: string
          id: string
          latitude: number | null
          longitude: number | null
          moderation_note: string | null
          processing_consent_at: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          submitted_by: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          city_original?: string | null
          consent_to_publish?: boolean
          country: string
          country_original?: string | null
          created_at?: string
          family_id: string
          guest_delete_token?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          moderation_note?: string | null
          processing_consent_at?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_by?: string | null
          user_id?: string | null
        }
        Update: {
          city?: string | null
          city_original?: string | null
          consent_to_publish?: boolean
          country?: string
          country_original?: string | null
          created_at?: string
          family_id?: string
          guest_delete_token?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          moderation_note?: string | null
          processing_consent_at?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_by?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "map_points_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "map_points_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          sender_id: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messaging_send_events: {
        Row: {
          id: number
          kind: string
          sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: never
          kind: string
          sent_at?: string
          user_id: string
        }
        Update: {
          id?: never
          kind?: string
          sent_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messaging_send_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notable_people: {
        Row: {
          about: string
          created_at: string
          family_id: string
          id: string
          page: string
          person: string
          quote: string
          source_document_id: string
          source_page_index: number
          status: string
          years: string | null
        }
        ComputedFields: never
        Insert: {
          about: string
          created_at?: string
          family_id: string
          id?: string
          page: string
          person: string
          quote: string
          source_document_id: string
          source_page_index: number
          status?: string
          years?: string | null
        }
        Update: {
          about?: string
          created_at?: string
          family_id?: string
          id?: string
          page?: string
          person?: string
          quote?: string
          source_document_id?: string
          source_page_index?: number
          status?: string
          years?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notable_people_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notable_people_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "source_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      ossetia_places: {
        Row: {
          aliases: string[]
          created_at: string
          id: string
          kind: string
          latitude: number
          longitude: number
          name: string
          region: string
          sources: string[]
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          created_at?: string
          id?: string
          kind: string
          latitude: number
          longitude: number
          name: string
          region: string
          sources: string[]
        }
        Update: {
          aliases?: string[]
          created_at?: string
          id?: string
          kind?: string
          latitude?: number
          longitude?: number
          name?: string
          region?: string
          sources?: string[]
        }
        Relationships: []
      }
      participant_activity: {
        Row: {
          last_seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_seen_at?: string
          user_id: string
        }
        Update: {
          last_seen_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "participant_activity_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      participant_marks: {
        Row: {
          city: string | null
          consent_to_publish: boolean
          country: string
          created_at: string
          family_id: string
          id: string
          latitude: number | null
          longitude: number | null
          moderation_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          consent_to_publish?: boolean
          country: string
          created_at?: string
          family_id: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          moderation_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          city?: string | null
          consent_to_publish?: boolean
          country?: string
          created_at?: string
          family_id?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          moderation_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "participant_marks_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      point_submission_limits: {
        Row: {
          bucket: string
          last_submission: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          last_submission: string
        }
        Update: {
          bucket?: string
          last_submission?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          about: string
          allow_messages: boolean
          avatar_path: string | null
          city: string
          country: string
          created_at: string
          display_name: string
          email_notifications: boolean
          family_id: string | null
          family_name: string
          id: string
          processing_consent_at: string | null
          show_on_map: boolean
          surname_form: string
        }
        ComputedFields: never
        Insert: {
          about?: string
          allow_messages?: boolean
          avatar_path?: string | null
          city?: string
          country?: string
          created_at?: string
          display_name?: string
          email_notifications?: boolean
          family_id?: string | null
          family_name?: string
          id: string
          processing_consent_at?: string | null
          show_on_map?: boolean
          surname_form?: string
        }
        Update: {
          about?: string
          allow_messages?: boolean
          avatar_path?: string | null
          city?: string
          country?: string
          created_at?: string
          display_name?: string
          email_notifications?: boolean
          family_id?: string | null
          family_name?: string
          id?: string
          processing_consent_at?: string | null
          show_on_map?: boolean
          surname_form?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      registration_consents: {
        Row: {
          accepted_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          user_id: string
        }
        Update: {
          accepted_at?: string
          user_id?: string
        }
        Relationships: []
      }
      site_bans: {
        Row: {
          admin_id: string | null
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_id?: string | null
          created_at?: string
          user_id: string
        }
        Update: {
          admin_id?: string | null
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_bans_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      source_documents: {
        Row: {
          author_or_organization: string
          citation: string
          created_at: string
          id: string
          lineage_scanned_at: string | null
          pages_count: number
          publication_year: number | null
          status: string
          title: string
          url: string
        }
        ComputedFields: never
        Insert: {
          author_or_organization?: string
          citation?: string
          created_at?: string
          id?: string
          lineage_scanned_at?: string | null
          pages_count?: number
          publication_year?: number | null
          status?: string
          title: string
          url?: string
        }
        Update: {
          author_or_organization?: string
          citation?: string
          created_at?: string
          id?: string
          lineage_scanned_at?: string | null
          pages_count?: number
          publication_year?: number | null
          status?: string
          title?: string
          url?: string
        }
        Relationships: []
      }
      source_pages: {
        Row: {
          content: string
          content_norm: string | null
          document_id: string
          id: string
          metadata: NonNullable<Json>
          page_index: number
          printed_page: string
          tsv: unknown
        }
        ComputedFields: never
        Insert: {
          content: string
          content_norm?: never
          document_id: string
          id?: string
          metadata?: NonNullable<Json>
          page_index: number
          printed_page?: string
          tsv?: never
        }
        Update: {
          content?: string
          content_norm?: never
          document_id?: string
          id?: string
          metadata?: NonNullable<Json>
          page_index?: number
          printed_page?: string
          tsv?: never
        }
        Relationships: [
          {
            foreignKeyName: "source_pages_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "source_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      story_submission_limits: {
        Row: {
          bucket: string
          last_submission: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          last_submission: string
        }
        Update: {
          bucket?: string
          last_submission?: string
        }
        Relationships: []
      }
      story_submissions: {
        Row: {
          contact_consent: boolean
          created_at: string
          family_id: string
          id: string
          kind: string
          processing_consent_at: string
          source_url: string
          status: string
          text: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          contact_consent?: boolean
          created_at?: string
          family_id: string
          id?: string
          kind: string
          processing_consent_at?: string
          source_url?: string
          status?: string
          text: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          contact_consent?: boolean
          created_at?: string
          family_id?: string
          id?: string
          kind?: string
          processing_consent_at?: string
          source_url?: string
          status?: string
          text?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "story_submissions_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_submissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      support_messages: {
        Row: {
          body: string
          created_at: string
          id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          status?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_messages_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      support_replies: {
        Row: {
          author_id: string
          body: string
          created_at: string
          email_id: string | null
          email_status: string
          from_staff: boolean
          id: string
          message_id: string
          read_at: string | null
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          email_id?: string | null
          email_status?: string
          from_staff: boolean
          id?: string
          message_id: string
          read_at?: string | null
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          email_id?: string | null
          email_status?: string
          from_staff?: boolean
          id?: string
          message_id?: string
          read_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "support_replies_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "support_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      surname_cards: {
        Row: {
          created_at: string
          created_by: string | null
          family_id: string
          id: string
          origin: string
          sort_order: number
          source_title: string
          source_url: string
          status: string
          summary: string
          title: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          family_id: string
          id?: string
          origin?: string
          sort_order?: number
          source_title?: string
          source_url?: string
          status?: string
          summary: string
          title: string
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          family_id?: string
          id?: string
          origin?: string
          sort_order?: number
          source_title?: string
          source_url?: string
          status?: string
          summary?: string
          title?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "surname_cards_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "surname_cards_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      surname_mentions: {
        Row: {
          created_at: string
          document_id: string
          family_id: string
          hits: number
          id: string
          matched_text: string
          page_index: number
          snippet: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_id: string
          family_id: string
          hits?: number
          id?: string
          matched_text: string
          page_index: number
          snippet: string
        }
        Update: {
          created_at?: string
          document_id?: string
          family_id?: string
          hits?: number
          id?: string
          matched_text?: string
          page_index?: number
          snippet?: string
        }
        Relationships: [
          {
            foreignKeyName: "surname_mentions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "source_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "surname_mentions_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "families"
            referencedColumns: ["id"]
          },
        ]
      }
      surname_reviews: {
        Row: {
          created_at: string
          explanation: string
          relation: string
          relative_surname: string
          status: string
          surname: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          explanation: string
          relation: string
          relative_surname?: string
          status?: string
          surname: string
          user_id: string
        }
        Update: {
          created_at?: string
          explanation?: string
          relation?: string
          relative_surname?: string
          status?: string
          surname?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "surname_reviews_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_lineage_people: {
        Row: {
          birth_year: number | null
          created_at: string
          death_year: number | null
          evidence_kind: string | null
          evidence_url: string | null
          generation: number
          given_name: string
          id: string
          is_living: boolean
          note: string | null
          owner_id: string
          patronymic: string | null
          place: string | null
          updated_at: string
          lineage_person_is_living: boolean | null
        }
        ComputedFields: "lineage_person_is_living"
        Insert: {
          birth_year?: number | null
          created_at?: string
          death_year?: number | null
          evidence_kind?: string | null
          evidence_url?: string | null
          generation: number
          given_name: string
          id?: string
          is_living?: boolean
          note?: string | null
          owner_id?: string
          patronymic?: string | null
          place?: string | null
          updated_at?: string
        }
        Update: {
          birth_year?: number | null
          created_at?: string
          death_year?: number | null
          evidence_kind?: string | null
          evidence_url?: string | null
          generation?: number
          given_name?: string
          id?: string
          is_living?: boolean
          note?: string | null
          owner_id?: string
          patronymic?: string | null
          place?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      village_aliases: {
        Row: {
          alias: string
          created_at: string
          id: string
          source: string
          village_id: string
        }
        ComputedFields: never
        Insert: {
          alias: string
          created_at?: string
          id?: string
          source: string
          village_id: string
        }
        Update: {
          alias?: string
          created_at?: string
          id?: string
          source?: string
          village_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "village_aliases_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
        ]
      }
      villages: {
        Row: {
          coord_source: string | null
          created_at: string
          id: string
          kind: string
          lat: number | null
          lon: number | null
          name: string
          qualifier: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          coord_source?: string | null
          created_at?: string
          id?: string
          kind?: string
          lat?: number | null
          lon?: number | null
          name: string
          qualifier?: string | null
          source: string
        }
        Update: {
          coord_source?: string | null
          created_at?: string
          id?: string
          kind?: string
          lat?: number | null
          lon?: number | null
          name?: string
          qualifier?: string | null
          source?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      blocked_participants: {
        Args: Record<PropertyKey, never>
        Returns: {
          display_name: string
          family_name: string
          user_id: string
        }[]
      }
      can_contact_participant: { Args: { _target: string }; Returns: boolean }
      can_read_conversation: { Args: { _id: string }; Returns: boolean }
      canonical_family_name: { Args: { v: string }; Returns: string }
      claim_point_slot: { Args: { _bucket: string }; Returns: boolean }
      claim_story_slot: { Args: { _bucket: string }; Returns: boolean }
      decide_conversation: {
        Args: { _conversation: string; _decision: string }
        Returns: undefined
      }
      enforce_messaging_frequency: {
        Args: { _kind: string; _user: string }
        Returns: undefined
      }
      family_candidates: {
        Args: { _name: string }
        Returns: {
          family_id: string
          name: string
          slug: string
          sources: string[]
        }[]
      }
      family_key: { Args: { v: string }; Returns: string }
      family_pages: {
        Args: { _family_id: string; _fuzzy?: boolean; _threshold?: number }
        Returns: {
          document_id: string
          form: string
          how: string
          low_quality: boolean
          page_index: number
          printed_page: string
          snippet: string
          title: string
        }[]
      }
      family_search_stems: {
        Args: Record<PropertyKey, never>
        Returns: {
          family_id: string
          stem: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_auto_admin_email: {
        Args: { _confirmed: boolean; _email: string }
        Returns: boolean
      }
      is_support_staff: { Args: { _user_id: string }; Returns: boolean }
      lineage_claim_checks: {
        Args: {
          c: Omit<
            Database["public"]["Tables"]["lineage_claims"]["Row"],
            Database["public"]["Tables"]["lineage_claims"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      lineage_person_is_living: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["user_lineage_people"]["Row"],
            Database["public"]["Tables"]["user_lineage_people"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      lineage_source_is_public: {
        Args: { _card: string; _document: string }
        Returns: boolean
      }
      mark_conversation_read: {
        Args: { _conversation: string }
        Returns: undefined
      }
      merge_families: {
        Args: { _source: string; _target: string }
        Returns: undefined
      }
      message_contacts: {
        Args: { _points: string[] }
        Returns: {
          avatar_path: string
          city: string
          display_name: string
          family_name: string
          point_id: string
          user_id: string
        }[]
      }
      messaging_inbox: { Args: Record<PropertyKey, never>; Returns: Json }
      public_book_facts: {
        Args: { _family_ids: string[] }
        Returns: {
          author: string
          family_id: string
          family_name: string
          family_slug: string
          id: string
          kind: string
          person: string
          printed_page: string
          quote: string
          quote_only: boolean
          related_family_id: string
          related_name: string
          related_slug: string
          relation: string
          source_document_id: string
          summary: string
          title: string
          village: string
          year: number
          years: string
        }[]
      }
      public_catalog_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          fact_count: number
          family_id: string
          first_fact: string
          list_count: number
          villages: Json
        }[]
      }
      public_family_participant_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          family_id: string
          participant_count: number
        }[]
      }
      public_family_villages: {
        Args: { _family_id: string }
        Returns: {
          census: Json
          census_dvory: number
          kind: string
          lat: number
          lon: number
          name: string
          qualifier: string
          sources: Json
          village_id: string
        }[]
      }
      public_lineage_sources: {
        Args: Record<PropertyKey, never>
        Returns: {
          citation: string
          id: string
          url: string
        }[]
      }
      public_map_city_families: {
        Args: { _family_id?: string }
        Returns: {
          city: string
          city_mark_count: number
          city_point_id: string
          country: string
          family_id: string
          latitude: number
          longitude: number
          mark_count: number
          point_id: string
        }[]
      }
      public_map_points: {
        Args: Record<PropertyKey, never>
        Returns: {
          city: string
          consent_to_publish: boolean
          country: string
          created_at: string
          family_id: string
          id: string
          latitude: number
          longitude: number
          status: string
        }[]
      }
      public_participant_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      report_conversation: {
        Args: {
          _conversation: string
          _details: string
          _message: string
          _reason: string
        }
        Returns: string
      }
      report_dialog: {
        Args: { _conversation: string; _details: string; _reason: string }
        Returns: string
      }
      resolve_family: { Args: { _name: string }; Returns: string }
      resolve_family_id: { Args: { n: string }; Returns: string }
      review_conversation_report: {
        Args: { _ban: boolean; _report: string }
        Returns: undefined
      }
      scan_source_mentions: {
        Args: { _document_id?: string; _family_id?: string }
        Returns: number
      }
      scan_source_mentions_internal: {
        Args: { _document_id?: string; _family_id?: string }
        Returns: number
      }
      search_sources: {
        Args: { _limit?: number; _q: string }
        Returns: {
          document_id: string
          page_index: number
          printed_page: string
          snippet: string
          title: string
        }[]
      }
      send_chat_message: {
        Args: { _body: string; _conversation: string }
        Returns: string
      }
      set_participant_block: {
        Args: { _blocked: boolean; _target: string }
        Returns: undefined
      }
      start_conversation: {
        Args: { _body: string; _target: string }
        Returns: string
      }
      sync_family_relations: { Args: { fid: string }; Returns: undefined }
      touch_participant_activity: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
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
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
