import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Banner } from "@/components/ui/Banner";
import { MusicCard } from "@/components/music/MusicCard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ArchiveDownloadOptions } from "@/components/music/ArchivePartPicker";
import { motion } from "framer-motion";
import { useMusicasByCategoria } from "@/hooks/useMusics";
import { MusicGridSkeleton } from "@/components/ui/Skeletons";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Music, Folder, ArrowLeft, Download, ListPlus } from "lucide-react";
import { downloadMultiple, hasFileSystemAccess, pickZipDestination } from "@/services/zipService";

import { toast } from "sonner";
import { useHasActiveSubscription } from "@/hooks/useUser";
import { usePlayerStore } from "@/stores/playerStore";
import { useNavigate } from "react-router-dom";
import { usePagination } from "@/hooks/usePagination";

const CategoriaPage = () => {
  const { id } = useParams<{ id: string }>();
  const { data: tracks, isLoading, error, refetch } = useMusicasByCategoria(id);
  const [selectedSubfolder, setSelectedSubfolder] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [batch, setBatch] = useState<{ items: { id: string; fileSize?: number | null }[]; label: string } | null>(null);
  const { hasAccess } = useHasActiveSubscription();
  const navigate = useNavigate();

  // Get unique subfolders
  const subfolders = tracks
    ? [...new Set(tracks.filter((t) => t.subfolder).map((t) => t.subfolder as string))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" }))
    : [];

  // Loose tracks (no subfolder)
  const looseTracks = tracks?.filter((t) => !t.subfolder) ?? [];

  // Filtered tracks when a subfolder is selected
  const filteredTracks = selectedSubfolder
    ? tracks?.filter((t) => t.subfolder === selectedSubfolder) ?? []
    : [];

  const showSubfolderView = !selectedSubfolder && subfolders.length > 0;

  const { paginatedItems, PaginationComponent } = usePagination(
    selectedSubfolder ? filteredTracks : !showSubfolderView ? tracks ?? [] : [],
    24
  );

  const handleBatchDownload = async (musicas: { id: string }[], label: string) => {
    if (!musicas.length) return;
    if (!hasAccess) {
      toast.error("Assine um plano para baixar pastas e categorias.");
      navigate("/planos");
      return;
    }
    // Abrir seletor "Salvar como…" antes de qualquer await que invalide a user activation
    let fileHandle: any = null;
    if (hasFileSystemAccess()) {
      try {
        const picked = await pickZipDestination(label);
        if (picked === "cancelled") return;
        fileHandle = picked;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Erro ao abrir seletor.");
        return;
      }
    }
    setDownloading(true);
    try {
      const result = await downloadMultiple(
        musicas.map((m) => m.id),
        label,
        undefined,
        fileHandle
      );
      if (!result) return;
      if (result.failed > 0) {
        toast.warning(
          `ZIP de "${label}" gerado com ${result.downloaded} faixa(s). ${result.failed} ficaram pendentes. Confira FAIXAS PENDENTES.txt dentro do ZIP.`,
          { duration: 10000 }
        );
      } else {
        toast.success(`ZIP encaminhado para salvar. ${result.downloaded} faixa(s).`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao preparar download.");
    } finally {
      setDownloading(false);
    }
  };

  // Avisa se o usuário tentar fechar a aba durante o download
  useEffect(() => {
    if (!downloading) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [downloading]);

  const categoryName = id ? id.charAt(0).toUpperCase() + id.slice(1) : "Categoria";

  return (
    <div className="space-y-8">
      <Dialog open={!!batch} onOpenChange={open => { if (!open) setBatch(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Baixar {batch?.label}</DialogTitle>
            <DialogDescription>Escolha o formato antes de iniciar o download.</DialogDescription>
          </DialogHeader>
          {batch && <ArchiveDownloadOptions items={batch.items} name={batch.label}
            onComplete={hasFileSystemAccess() ? () => {
              setBatch(null);
              void handleBatchDownload(batch.items, batch.label);
            } : undefined}
            onDownload={(items, name) => { setBatch(null); void handleBatchDownload(items, name); }} />}
        </DialogContent>
      </Dialog>
      <Banner
        title={selectedSubfolder ? selectedSubfolder : categoryName}
        subtitle={
          selectedSubfolder
            ? `${filteredTracks.length} músicas`
            : `${tracks?.length ?? 0} músicas disponíveis`
        }
      />

      <div className="flex items-center justify-between gap-3">
        <div>
          {selectedSubfolder && (
            <button
              onClick={() => setSelectedSubfolder(null)}
              className="flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar para {categoryName}
            </button>
          )}
        </div>

        {!isLoading && !error && (
          <div className="flex items-center gap-2">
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
            <Button
              size="sm"
              variant="outline"
              disabled={downloading}
              onClick={() => {
                const selectedTracks = selectedSubfolder ? filteredTracks : tracks ?? [];
                const label = selectedSubfolder ?? categoryName;
                if (!hasAccess) {
                  toast.error("Assine um plano para baixar pastas e categorias.");
                  navigate("/planos");
                  return;
                }
                if (selectedTracks.length) setBatch({
                  items: selectedTracks.map(track => ({ id: track.id, fileSize: track.file_size })),
                  label,
                });
              }}
            >
              <Download className="mr-1.5 h-4 w-4" />
              {downloading ? "Preparando..." : selectedSubfolder ? "Baixar pasta" : "Baixar categoria"}
            </Button>
          </div>
        )}
      </div>

      {error && <ErrorState message="Erro ao carregar categoria." onRetry={() => refetch()} />}

      {isLoading && <MusicGridSkeleton count={6} />}

      {!isLoading && !error && (tracks?.length ?? 0) === 0 && (
        <EmptyState icon={Music} title="Nenhuma música nesta categoria." />
      )}

      {downloading && (
        <p className="text-xs text-muted-foreground rounded-md border border-border bg-card p-3">
          ⚠️ Mantenha esta aba aberta e o computador ligado até o download concluir. Se o PC hibernar, o download será interrompido.
        </p>
      )}

      {/* Subfolder navigation view */}
      {!isLoading && !error && showSubfolderView && (
        <>
          <motion.div
            initial="hidden"
            animate="show"
            variants={{ show: { transition: { staggerChildren: 0.04 } } }}
            className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"
          >
            {subfolders.map((folder) => {
              const count = tracks?.filter((t) => t.subfolder === folder).length ?? 0;
              return (
                <motion.button
                  key={folder}
                  variants={{ hidden: { opacity: 0, y: 15 }, show: { opacity: 1, y: 0 } }}
                  onClick={() => setSelectedSubfolder(folder)}
                  className="group flex flex-col items-center gap-3 rounded-xl border border-border/50 bg-card p-4 text-center transition-all hover:border-primary/30 hover:bg-accent hover:shadow-md"
                >
                  <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary/20">
                    <Folder className="h-8 w-8" />
                  </div>
                  <div className="min-w-0 w-full">
                    <p className="truncate text-sm font-medium text-foreground">{folder}</p>
                    <p className="text-xs text-muted-foreground">{count} músicas</p>
                  </div>
                </motion.button>
              );
            })}
          </motion.div>

          {/* Loose tracks below folders */}
          {looseTracks.length > 0 && (
            <>
              <h3 className="text-sm font-medium text-muted-foreground">Músicas avulsas</h3>
              <motion.div
                initial="hidden"
                animate="show"
                variants={{ show: { transition: { staggerChildren: 0.04 } } }}
                className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"
              >
                {looseTracks.map((t) => (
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
                      queueContext={looseTracks}
                    />
                  </motion.div>
                ))}
              </motion.div>
            </>
          )}
        </>
      )}

      {/* Selected subfolder or no subfolders — show tracks directly */}
      {!isLoading && !error && (selectedSubfolder ? filteredTracks.length > 0 : !showSubfolderView && (tracks?.length ?? 0) > 0) && (
        <>
          <motion.div
            initial="hidden"
            animate="show"
            variants={{ show: { transition: { staggerChildren: 0.04 } } }}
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
                  queueContext={selectedSubfolder ? filteredTracks : (tracks ?? [])}
                />
              </motion.div>
            ))}
          </motion.div>
          <PaginationComponent />
        </>
      )}
    </div>
  );
};

export default CategoriaPage;
