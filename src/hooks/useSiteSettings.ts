import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export interface SiteSettings {
  id: string;
  landing_page_content?: Json;
  maintenance_mode: boolean;
  maintenance_title: string;
  maintenance_message: string;
  whatsapp_number: string | null;
  discografias_valor: number;
  updated_at: string;
  sales_video_url: string | null;
  supplier_name: string | null;
  supplier_cpf: string | null;
  supplier_trade_name: string | null;
  supplier_address: string | null;
  supplier_email: string | null;
  supplier_phone: string | null;
}

export interface PixelSettings {
  id: string;
  meta_enabled: boolean;
  meta_pixel_id: string | null;
  meta_events: Record<string, boolean>;
  google_ads_enabled: boolean;
  google_ads_conversion_id: string | null;
  google_ads_labels: Record<string, string>;
  gtm_enabled: boolean;
  gtm_container_id: string | null;
  ga4_enabled: boolean;
  ga4_measurement_id: string | null;
  kwai_enabled: boolean;
  kwai_pixel_id: string | null;
  utmify_enabled: boolean;
  tiktok_enabled: boolean;
  tiktok_pixel_id: string | null;
  meta_test_event_code: string | null;
  updated_at: string;
}

export interface PixelSecrets {
  id: string;
  meta_access_token: string | null;
  meta_ad_account_id: string | null;
  tiktok_access_token: string | null;
  kwai_access_token: string | null;
  utmify_token: string | null;
}

export function useSiteSettings() {
  return useQuery<SiteSettings | null>({
    queryKey: ["site-settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("site_settings")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as SiteSettings | null;
    },
    staleTime: 60_000,
  });
}

export function useUpdateSiteSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; values: Partial<SiteSettings> }) => {
      const { error } = await supabase.from("site_settings")
        .update(input.values)
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["site-settings"] }),
  });
}

export function usePixelSettings() {
  return useQuery<PixelSettings | null>({
    queryKey: ["pixel-settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("pixel_settings")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as PixelSettings | null;
    },
    staleTime: 60_000,
  });
}

export function useUpdatePixelSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; values: Partial<PixelSettings> }) => {
      const { error } = await supabase.from("pixel_settings")
        .update(input.values)
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pixel-settings"] }),
  });
}

// ===== Tokens secretos (admin-only) =====
export function usePixelSecrets() {
  return useQuery<PixelSecrets | null>({
    queryKey: ["pixel-secrets"],
    queryFn: async () => {
      const { data, error } = await supabase.from("pixel_settings_secrets")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as PixelSecrets | null;
    },
    staleTime: 60_000,
  });
}

export function useUpdatePixelSecrets() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (values: Partial<PixelSecrets>) => {
      const client = supabase.from("pixel_settings_secrets");
      // Pega ou cria uma única linha
      const { data: existing } = await client
        .select("id")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existing?.id) {
        const { error } = await client
          .update({ ...values, updated_at: new Date().toISOString() })
          .eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await client.insert({ ...values });
        if (error) throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pixel-secrets"] }),
  });
}
