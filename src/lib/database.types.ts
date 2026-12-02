export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '17.1';
  };
  public: {
    Tables: {
      admin_users: {
        Row: {
          created_at: string;
          email: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          email: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      cake_models: {
        Row: {
          created_at: string;
          id: number;
          image_url: string;
          is_active: boolean;
          is_featured: boolean;
          ref_code: string;
          sort_order: number;
          tier_id: number;
          title: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: never;
          image_url: string;
          is_active?: boolean;
          is_featured?: boolean;
          ref_code: string;
          sort_order?: number;
          tier_id: number;
          title?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: never;
          image_url?: string;
          is_active?: boolean;
          is_featured?: boolean;
          ref_code?: string;
          sort_order?: number;
          tier_id?: number;
          title?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cake_models_tier_id_fkey';
            columns: ['tier_id'];
            isOneToOne: false;
            referencedRelation: 'cake_tiers';
            referencedColumns: ['id'];
          },
        ];
      };
      cake_tiers: {
        Row: {
          created_at: string;
          description_en: string;
          description_fr: string;
          id: number;
          is_active: boolean;
          portions_en: string;
          portions_fr: string;
          price: number;
          price_formatted: string;
          slug: string;
          sort_order: number;
          title_en: string;
          title_fr: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description_en?: string;
          description_fr?: string;
          id?: never;
          is_active?: boolean;
          portions_en?: string;
          portions_fr?: string;
          price: number;
          price_formatted: string;
          slug: string;
          sort_order?: number;
          title_en: string;
          title_fr: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description_en?: string;
          description_fr?: string;
          id?: never;
          is_active?: boolean;
          portions_en?: string;
          portions_fr?: string;
          price?: number;
          price_formatted?: string;
          slug?: string;
          sort_order?: number;
          title_en?: string;
          title_fr?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      products: {
        Row: {
          badge_en: string | null;
          badge_fr: string | null;
          category: 'sweet_pastry' | 'savory_catering';
          created_at: string;
          description_en: string;
          description_fr: string;
          id: number;
          image_url: string;
          is_active: boolean;
          price_formatted: string;
          slug: string;
          sort_order: number;
          title_en: string;
          title_fr: string;
          updated_at: string;
        };
        Insert: {
          badge_en?: string | null;
          badge_fr?: string | null;
          category: 'sweet_pastry' | 'savory_catering';
          created_at?: string;
          description_en?: string;
          description_fr?: string;
          id?: never;
          image_url: string;
          is_active?: boolean;
          price_formatted?: string;
          slug: string;
          sort_order?: number;
          title_en: string;
          title_fr: string;
          updated_at?: string;
        };
        Update: {
          badge_en?: string | null;
          badge_fr?: string | null;
          category?: 'sweet_pastry' | 'savory_catering';
          created_at?: string;
          description_en?: string;
          description_fr?: string;
          id?: never;
          image_url?: string;
          is_active?: boolean;
          price_formatted?: string;
          slug?: string;
          sort_order?: number;
          title_en?: string;
          title_fr?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      quote_requests: {
        Row: {
          admin_notes: string;
          budget_estimate: string | null;
          created_at: string;
          customer_name: string;
          event_date: string | null;
          flavor_or_theme: string | null;
          guest_count: string | null;
          id: number;
          occasion: string;
          status: 'new' | 'contacted' | 'confirmed' | 'completed' | 'cancelled';
          updated_at: string;
        };
        Insert: {
          admin_notes?: string;
          budget_estimate?: string | null;
          created_at?: string;
          customer_name: string;
          event_date?: string | null;
          flavor_or_theme?: string | null;
          guest_count?: string | null;
          id?: never;
          occasion: string;
          status?: 'new' | 'contacted' | 'confirmed' | 'completed' | 'cancelled';
          updated_at?: string;
        };
        Update: {
          admin_notes?: string;
          budget_estimate?: string | null;
          created_at?: string;
          customer_name?: string;
          event_date?: string | null;
          flavor_or_theme?: string | null;
          guest_count?: string | null;
          id?: never;
          occasion?: string;
          status?: 'new' | 'contacted' | 'confirmed' | 'completed' | 'cancelled';
          updated_at?: string;
        };
        Relationships: [];
      };
      testimonials: {
        Row: {
          created_at: string;
          designation: string;
          id: number;
          image_url: string;
          is_active: boolean;
          name: string;
          quote_en: string;
          quote_fr: string;
          rating: number;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          designation?: string;
          id?: never;
          image_url?: string;
          is_active?: boolean;
          name: string;
          quote_en: string;
          quote_fr: string;
          rating?: number;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          designation?: string;
          id?: never;
          image_url?: string;
          is_active?: boolean;
          name?: string;
          quote_en?: string;
          quote_fr?: string;
          rating?: number;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type CakeTierRow = Database['public']['Tables']['cake_tiers']['Row'];
export type CakeModelRow = Database['public']['Tables']['cake_models']['Row'];
export type ProductRow = Database['public']['Tables']['products']['Row'];
export type TestimonialRow = Database['public']['Tables']['testimonials']['Row'];
export type QuoteRequestRow = Database['public']['Tables']['quote_requests']['Row'];
