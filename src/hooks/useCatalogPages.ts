import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Musica } from "@/types/database";
import type { QueuePage } from "@/stores/playerStore";

export const CATALOG_PAGE_SIZE = 24;

type CatalogFilter = { repertoire?: string; folder?: string | null; search?: string };

function trackPageQuery(filter: CatalogFilter, page: number) {
  return {
    queryKey: filter.repertoire ? ["repertorio-musicas", filter.repertoire, "page", filter.folder ?? null, filter.search ?? "", page]
      : ["musicas", "catalog", filter.search ?? "", page],
    queryFn: async (): Promise<Musica[]> => {
      const { data, error } = await supabase.rpc("catalog_track_page", {
        p_search: filter.search,
        p_repertoire: filter.repertoire,
        p_folder: filter.folder ?? undefined,
        p_offset: (page - 1) * CATALOG_PAGE_SIZE,
        p_limit: CATALOG_PAGE_SIZE,
      });
      if (error) throw error;
      return data.map(track => ({ duration: 0, file_size: null, categoria_id: null, created_at: "", ...track }));
    },
  };
}

export function useCatalogPage(filter: CatalogFilter, page: number, enabled = true) {
  const client = useQueryClient();
  const pageQuery = useQuery({ ...trackPageQuery(filter, page), enabled });

  function queuePage(total: number): QueuePage {
    const lastPage = Math.ceil(total / CATALOG_PAGE_SIZE);
    return {
      page,
      load: async (direction, fromPage) => {
        if (lastPage <= 1) return null;
        const target = ((fromPage - 1 + direction + lastPage) % lastPage) + 1;
        return { page: target, tracks: await client.fetchQuery(trackPageQuery(filter, target)) };
      },
    };
  }

  return { ...pageQuery, queuePage };
}

export function useCatalogCount(search = "") {
  return useQuery({
    queryKey: ["musicas", "count", search],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("catalog_track_count", { p_search: search });
      if (error) throw error;
      return data;
    },
  });
}
