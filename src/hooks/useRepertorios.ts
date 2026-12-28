import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Musica } from "@/types/database";
import { buildRepertoireCoverVariants } from "@/lib/repertoireCovers";

export interface Repertorio {
  id: string;
  name: string;
  description: string | null;
  cover_url: string | null;
  user_id: string | null;
  created_at: string;
  featured?: boolean;
  ready_zip_enabled?: boolean;
  badge_text?: string | null;
  badge_bg_color?: string | null;
  badge_text_color?: string | null;
}

export interface RepertorioWithCount extends Repertorio {
  musica_count: number;
  total_size: number;
}

export async function uploadRepertorioCover(file: File, repertorioId: string): Promise<string> {
  const ext = file.name.split(".").pop()?.replace(/[^a-z0-9]/gi, "") || "jpg";
  const version = `v1-${crypto.randomUUID()}`;
  const prefix = `${repertorioId}/${version}`;
  const variants = await buildRepertoireCoverVariants(file);
  const bucket = supabase.storage.from("repertorio-covers");
  const uploads = await Promise.all([
    bucket.upload(`${prefix}-original.${ext}`, file, { contentType: file.type }),
    ...variants.map(({ width, blob }) => bucket.upload(`${prefix}-${width}.webp`, blob, {
      contentType: "image/webp", cacheControl: "31536000",
    })),
  ]);
  const failure = uploads.find(upload => upload.error)?.error;
  if (failure) throw failure;
  return bucket.getPublicUrl(`${prefix}-640.webp`).data.publicUrl;
}

const db = supabase as any;

export function useRepertorios() {
  return useQuery<RepertorioWithCount[]>({
    queryKey: ["repertorios"],
    queryFn: async () => {
      const { data, error } = await db
        .from("repertorios")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;

      const { data: totals, error: totalsError } = await supabase.rpc("catalog_repertoire_totals");
      if (totalsError) throw totalsError;
      const byRepertoire = new Map(totals.map(total => [total.repertoire_id, total]));
      return (data ?? []).map((r: Repertorio) => ({
        ...r,
        musica_count: byRepertoire.get(r.id)?.track_count ?? 0,
        total_size: byRepertoire.get(r.id)?.total_bytes ?? 0,
      }));
    },
  });
}

export function useRepertorioMusicas(repertorioId: string | undefined) {
  return useQuery<Musica[]>({
    queryKey: ["repertorio-musicas", repertorioId],
    queryFn: async () => {
      if (!repertorioId) return [];
      const allMusicas: Musica[] = [];
      let offset = 0;
      const limit = 1000;

      while (true) {
        const { data, error } = await db
          .from("repertorio_musicas")
          .select("musica_id, musicas(*)")
          .eq("repertorio_id", repertorioId)
          .range(offset, offset + limit - 1);
          
        if (error) throw error;
        if (!data || data.length === 0) break;

        allMusicas.push(...(data as any[]).map((rm) => rm.musicas as Musica));
        if (data.length < limit) break;
        offset += limit;
      }

      return allMusicas;
    },
    enabled: !!repertorioId,
  });
}

export function useCreateRepertorio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; description?: string; coverFile?: File }) => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Não autenticado");

      const { data, error } = await db
        .from("repertorios")
        .insert({ name: input.name, description: input.description ?? null, user_id: user.id })
        .select()
        .single();
      if (error) throw error;

      if (input.coverFile && data) {
        const coverUrl = await uploadRepertorioCover(input.coverFile, data.id);
        const { error: coverError } = await db.from("repertorios").update({ cover_url: coverUrl }).eq("id", data.id);
        if (coverError) throw coverError;
        return { ...data, cover_url: coverUrl };
      }

      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["repertorios"] });
      qc.invalidateQueries({ queryKey: ["public-sales-repertorios"] });
    },
  });
}

export function useUpdateRepertorio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ repertorioId, name, description, coverFile, featured, ready_zip_enabled, badge_text, badge_bg_color, badge_text_color }: { repertorioId: string; name?: string; description?: string; coverFile?: File; featured?: boolean; ready_zip_enabled?: boolean; badge_text?: string | null; badge_bg_color?: string | null; badge_text_color?: string | null }) => {
      const updates: Record<string, any> = {};
      if (name !== undefined) updates.name = name;
      if (description !== undefined) updates.description = description;
      if (featured !== undefined) updates.featured = featured;
      if (ready_zip_enabled !== undefined) updates.ready_zip_enabled = ready_zip_enabled;
      if (badge_text !== undefined) updates.badge_text = badge_text;
      if (badge_bg_color !== undefined) updates.badge_bg_color = badge_bg_color;
      if (badge_text_color !== undefined) updates.badge_text_color = badge_text_color;

      if (coverFile) {
        const coverUrl = await uploadRepertorioCover(coverFile, repertorioId);
        updates.cover_url = coverUrl;
      }

      if (Object.keys(updates).length > 0) {
        const { error } = await db.from("repertorios").update(updates).eq("id", repertorioId);
        if (error) throw error;
      }
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["repertorios"] });
      qc.invalidateQueries({ queryKey: ["repertorio", vars.repertorioId] });
      qc.invalidateQueries({ queryKey: ["public-sales-repertorios"] });
    },
  });
}

export function useUpdateRepertorioCover() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ repertorioId, coverFile }: { repertorioId: string; coverFile: File }) => {
      const coverUrl = await uploadRepertorioCover(coverFile, repertorioId);
      const { error } = await db
        .from("repertorios")
        .update({ cover_url: coverUrl })
        .eq("id", repertorioId);
      if (error) throw error;
      return coverUrl;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["repertorios"] });
      qc.invalidateQueries({ queryKey: ["repertorio", vars.repertorioId] });
      qc.invalidateQueries({ queryKey: ["public-sales-repertorios"] });
    },
  });
}

export function useDeleteRepertorio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("repertorios").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["repertorios"] }),
  });
}

export function useAddMusicasToRepertorio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ repertorioId, musicaIds }: { repertorioId: string; musicaIds: string[] }) => {
      const rows = musicaIds.map((musica_id) => ({ repertorio_id: repertorioId, musica_id }));
      const { error } = await db.from("repertorio_musicas").upsert(rows, { onConflict: "repertorio_id,musica_id" });
      if (error) throw error;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["repertorio-musicas", vars.repertorioId] });
      qc.invalidateQueries({ queryKey: ["repertorios"] });
    },
  });
}

export function useRemoveMusicaFromRepertorio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ repertorioId, musicaId }: { repertorioId: string; musicaId: string }) => {
      const { error } = await db
        .from("repertorio_musicas")
        .delete()
        .eq("repertorio_id", repertorioId)
        .eq("musica_id", musicaId);
      if (error) throw error;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["repertorio-musicas", vars.repertorioId] });
      qc.invalidateQueries({ queryKey: ["repertorios"] });
    },
  });
}
export function useClearRepertorio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (repertorioId: string) => {
      const { error } = await db
        .from("repertorio_musicas")
        .delete()
        .eq("repertorio_id", repertorioId);
      if (error) throw error;
    },
    onSuccess: (_, repertorioId) => {
      qc.invalidateQueries({ queryKey: ["repertorio-musicas", repertorioId] });
      qc.invalidateQueries({ queryKey: ["repertorios"] });
    },
  });
}

export function useRemoveMusicasFromRepertorio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ repertorioId, musicaIds }: { repertorioId: string; musicaIds: string[] }) => {
      const { error } = await db
        .from("repertorio_musicas")
        .delete()
        .eq("repertorio_id", repertorioId)
        .in("musica_id", musicaIds);
      if (error) throw error;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["repertorio-musicas", vars.repertorioId] });
      qc.invalidateQueries({ queryKey: ["repertorios"] });
    },
  });
}
