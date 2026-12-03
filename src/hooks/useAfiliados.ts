import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useUser";
import type { Afiliado } from "@/types/database";
import { toast } from "sonner";

export interface AffiliateProgramSettings {
  id: number;
  enabled: boolean;
  referrals_per_reward: number;
  months_per_reward: number;
  bonus_interval: number;
  bonus_months: number;
  require_approved_payment: boolean;
  commission_enabled: boolean;
  default_commission_percent: number;
  offer_text: string;
}

export function useAffiliateProgramSettings() {
  return useQuery<AffiliateProgramSettings | null>({
    queryKey: ["affiliate-program-settings"],
    queryFn: async () => {
      const { data, error } = await (supabase.from("affiliate_program_settings" as any) as any)
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      return data as AffiliateProgramSettings | null;
    },
  });
}

export function useAfiliado() {
  const { user } = useAuth();

  return useQuery<Afiliado | null>({
    queryKey: ["afiliado", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data, error } = await (supabase.from("afiliados" as any) as any)
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw error;
      return data as Afiliado | null;
    },
    enabled: !!user,
  });
}

export function useGenerateAffiliateLink() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Não autenticado");

      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/affiliates`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session!.access_token}`,
            "Content-Type": "application/json",
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({ action: "generate-link" }),
        }
      );

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || "Falha ao gerar link");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["afiliado"] });
      toast.success("Link de afiliado gerado!");
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });
}

export function useIndicacoes() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["indicacoes", user?.id],
    queryFn: async () => {
      if (!user) return [];
      const { data: afiliado } = await (supabase.from("afiliados" as any) as any)
        .select("id")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!afiliado) return [];
      const { data, error } = await (supabase.from("indicacoes" as any) as any)
        .select(`
          *,
          referred_user:profiles!referred_user_id (
            email,
            name
          )
        `)
        .eq("afiliado_id", afiliado.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!user,
  });
}
