import { useState, useEffect } from "react";
import { Banner } from "@/components/ui/Banner";
import { MusicCard } from "@/components/music/MusicCard";
import { motion } from "framer-motion";
import { CATALOG_PAGE_SIZE, useCatalogCount, useCatalogPage } from "@/hooks/useCatalogPages";
import { MusicGridSkeleton } from "@/components/ui/Skeletons";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/input";
import { Search, Music, X, ListPlus } from "lucide-react";
import { usePagination } from "@/hooks/usePagination";
import { Button } from "@/components/ui/button";
import { usePlayerStore } from "@/stores/playerStore";
import { toast } from "sonner";

const TodasMusicasPage = () => {
  const [searchTerm, setSearchTerm] = useState("");
  const [view, setView] = useState({ search: "", page: 1 });
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const search = searchTerm.trim();
      setView(previous => previous.search === search ? previous : { search, page: 1 });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  const { data: total } = useCatalogCount();
  const { data: filteredTotal } = useCatalogCount(view.search);
  const { data: musicas, isLoading, error, refetch, queuePage } = useCatalogPage({ search: view.search }, view.page);
  const { paginatedItems, PaginationComponent } = usePagination(musicas, CATALOG_PAGE_SIZE, {
    page: view.page, total: filteredTotal ?? 0,
    onPageChange: page => setView(previous => ({ ...previous, page })),
  });

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <Banner 
          title="Todas as Músicas" 
          subtitle={`${total ?? 0} músicas disponíveis na coleção.`}
        />
        {!isLoading && !error && paginatedItems.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            className="text-destructive hover:bg-destructive/10 border-destructive/20"
            onClick={() => {
              if (confirm("Deseja realmente limpar toda a lista de reprodução atual?")) {
                usePlayerStore.getState().clearQueue();
                toast.success("Lista de reprodução limpa");
              }
            }}
          >
            Limpar lista
          </Button>
        )}
      </div>

      <div className="relative max-w-md mx-auto sm:mx-0">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Buscar nesta página..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="pl-9 pr-9"
        />
        {searchTerm && (
          <button 
            onClick={() => setSearchTerm("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {error && (
        <ErrorState
          message="Erro ao carregar músicas."
          onRetry={() => refetch()}
        />
      )}

      {isLoading ? (
        <MusicGridSkeleton count={12} />
      ) : paginatedItems.length > 0 ? (
        <>
          <motion.div
            initial="hidden"
            animate="show"
            variants={{ show: { transition: { staggerChildren: 0.02 } } }}
            className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"
          >
            {paginatedItems.map((t) => (
              <motion.div
                key={t.id}
                variants={{ hidden: { opacity: 0, y: 15 }, show: { opacity: 1, y: 0 } }}
              >
                <MusicCard 
                  id={t.id} 
                  title={t.title} 
                  artist={t.artist} 
                  coverUrl={t.cover_url} 
                  fileUrl={t.file_url} 
                  driveId={t.drive_id} 
                  queueContext={paginatedItems}
                  queuePage={queuePage(filteredTotal ?? 0)}
                />
              </motion.div>
            ))}
          </motion.div>
          <PaginationComponent />
        </>
      ) : (
        <EmptyState 
          icon={Music} 
          title={searchTerm ? "Nenhuma música encontrada." : "Nenhuma música disponível ainda."} 
          description={searchTerm ? "Tente buscar por outro termo." : "Novas músicas serão adicionadas em breve."}
        />
      )}
    </div>
  );
};

export default TodasMusicasPage;
