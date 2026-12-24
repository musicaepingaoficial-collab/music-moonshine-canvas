import { useParams, Link, useNavigate } from "react-router-dom";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { MusicCard } from "@/components/music/MusicCard";
import { MusicListRow } from "@/components/music/MusicListRow";
import { usePlayerStore } from "@/stores/playerStore";
import { Banner } from "@/components/ui/Banner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ErrorState } from "@/components/ui/ErrorState";
import { EmptyState } from "@/components/ui/EmptyState";
import { MusicGridSkeleton } from "@/components/ui/Skeletons";
import { motion } from "framer-motion";
import { ArrowLeft, Camera, ChevronDown, ChevronRight, Download, FolderOpen, HardDrive, Music2, Loader2, Eraser, ListPlus, LayoutGrid, List, AlertTriangle, RefreshCw, X } from "lucide-react";
import { downloadMultiple, getReadyRepertoireZip, hasFileSystemAccess, pickZipDestination, reportDownloadFailure, type DownloadArchiveItem } from "@/services/zipService";
import { ArchivePartPicker } from "@/components/music/ArchivePartPicker";
import { classifyDownloadError, type DownloadErrorInfo, type DownloadStage } from "@/services/downloadDiagnostics";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useRemoveMusicaFromRepertorio, useRemoveMusicasFromRepertorio, useUpdateRepertorioCover, useClearRepertorio } from "@/hooks/useRepertorios";
import { toast } from "sonner";
import { useMemo, useRef, useState, useEffect } from "react";
import type { Musica } from "@/types/database";
import { useHasActiveSubscription } from "@/hooks/useUser";
import { usePagination } from "@/hooks/usePagination";

interface FolderGroup {
  name: string | null;
  musicas: Musica[];
}

function groupBySubfolder(musicas: Musica[]): FolderGroup[] {
  const map = new Map<string | null, Musica[]>();
  for (const m of musicas) {
    const key = m.subfolder || null;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(m);
  }

  const groups: FolderGroup[] = [];
  const sorted = [...map.entries()].sort((a, b) => {
    if (a[0] === null) return 1;
    if (b[0] === null) return -1;
    // Sort by depth (number of slashes) first, then alphabetically
    const depthA = (a[0].match(/\//g) || []).length;
    const depthB = (b[0].match(/\//g) || []).length;
    if (depthA !== depthB) return depthA - depthB;
    return a[0].localeCompare(b[0]);
  });
  for (const [name, musicas] of sorted) {
    groups.push({ name, musicas });
  }
  return groups;
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  const kb = bytes / 1024;
  return `${kb.toFixed(0)} KB`;
}

const RepertorioPage = () => {
  const { id } = useParams<{ id: string }>();
  const [downloading, setDownloading] = useState(false);
  const [openingReadyZip, setOpeningReadyZip] = useState(false);
  const [downloadDone, setDownloadDone] = useState(0);
  const [downloadTotal, setDownloadTotal] = useState(0);
  const [downloadBytes, setDownloadBytes] = useState(0);
  const [downloadStage, setDownloadStage] = useState<DownloadStage>("preparing");
  const [downloadCurrentFile, setDownloadCurrentFile] = useState<string>("");
  const [downloadError, setDownloadError] = useState<{
    info: DownloadErrorInfo;
    retry: { items: DownloadArchiveItem[]; name: string; contextLabel: string };
  } | null>(null);
  const [pendingDownload, setPendingDownload] = useState<{
    items: DownloadArchiveItem[];
    name: string;
    label: string;
    wholeRepertoire?: boolean;
  } | null>(null);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
  const [folderViewMode, setFolderViewMode] = useState<"grid" | "list">(() => {
    if (typeof window === "undefined") return "grid";
    return (localStorage.getItem("repertorio:folderViewMode") as "grid" | "list") || "grid";
  });
  const handleSetFolderViewMode = (mode: "grid" | "list") => {
    setFolderViewMode(mode);
    try { localStorage.setItem("repertorio:folderViewMode", mode); } catch {}
  };
  const coverInputRef = useRef<HTMLInputElement>(null);
  const { hasAccess, isAdmin } = useHasActiveSubscription();
  const navigate = useNavigate();

  const removeSingle = useRemoveMusicaFromRepertorio();
  const removeMultiple = useRemoveMusicasFromRepertorio();
  const updateCover = useUpdateRepertorioCover();
  const clearRepertorio = useClearRepertorio();
  const queryClient = useQueryClient();

  const { data: repertorio, isLoading: loadingRep, error: errorRep, refetch } = useQuery({
    queryKey: ["repertorio", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("repertorios")
        .select("*")
        .eq("id", id!)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });

  const { data: musicas, isLoading: loadingMusicas } = useQuery<Musica[]>({
    queryKey: ["repertorio-musicas", id],
    queryFn: async () => {
      const allMusicas: Musica[] = [];
      let offset = 0;
      const limit = 1000;

      while (true) {
        const { data, error } = await supabase
          .from("repertorio_musicas")
          .select("musica_id, musicas(*)")
          .eq("repertorio_id", id!)
          .range(offset, offset + limit - 1);
          
        if (error) throw error;
        if (!data || data.length === 0) break;

        allMusicas.push(...(data as any[]).map((rm) => rm.musicas as Musica));
        if (data.length < limit) break;
        offset += limit;
      }

      return allMusicas;
    },
    enabled: !!id,
  });

  const totalSize = useMemo(() => {
    if (!musicas) return 0;
    return musicas.reduce((sum, m) => sum + (m.file_size || 0), 0);
  }, [musicas]);

  const groups = useMemo(() => groupBySubfolder(musicas ?? []), [musicas]);
  const hasFolders = groups.some((g) => g.name !== null);

  // Group folders by their parent folder for hierarchical navigation
  const folderTree = useMemo(() => {
    const rootFolders: string[] = [];
    const children: Record<string, string[]> = {};

    groups.forEach(g => {
      if (g.name) {
        const parts = g.name.split('/');
        if (parts.length === 1) {
          if (!rootFolders.includes(g.name)) rootFolders.push(g.name);
        } else {
          // Add all intermediate parents to the tree
          for (let i = 0; i < parts.length - 1; i++) {
            const parent = parts.slice(0, i + 1).join('/');
            const child = parts.slice(0, i + 2).join('/');
            
            if (i === 0 && !rootFolders.includes(parts[0])) {
              rootFolders.push(parts[0]);
            }
            
            if (!children[parent]) children[parent] = [];
            if (!children[parent].includes(child)) children[parent].push(child);
          }
        }
      }
    });

    // Sort folders alphabetically
    rootFolders.sort();
    Object.keys(children).forEach(key => children[key].sort());

    return { rootFolders, children };
  }, [groups]);

  const [navigationPath, setNavigationPath] = useState<string[]>([]);
  
  const currentLevelFolders = useMemo(() => {
    if (navigationPath.length === 0) return folderTree.rootFolders;
    const currentPath = navigationPath.join('/');
    return folderTree.children[currentPath] || [];
  }, [folderTree, navigationPath]);

  const handleFolderClick = (folderName: string) => {
    const parts = folderName.split('/');
    setNavigationPath(parts);
    // Only select the folder if it has music in this specific path
    const hasMusic = groups.some(g => g.name === folderName);
    if (hasMusic) {
      setSelectedFolder(folderName);
    } else {
      setSelectedFolder(null);
    }
  };

  const handleBreadcrumbClick = (index: number) => {
    if (index === -1) {
      setNavigationPath([]);
      setSelectedFolder(null);
    } else {
      const newPath = navigationPath.slice(0, index + 1);
      setNavigationPath(newPath);
      setSelectedFolder(newPath.join('/'));
    }
  };

  const toggleFolder = (folder: string) => {
    setSelectedFolder(folder === selectedFolder ? null : folder);
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folder)) next.delete(folder);
      else next.add(folder);
      return next;
    });
  };

  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);

  const displayMusicas = useMemo(() => {
    if (!selectedFolder) {
      return groups.find(g => g.name === null)?.musicas ?? [];
    }
    return groups.find(g => g.name === selectedFolder)?.musicas ?? [];
  }, [groups, selectedFolder]);

  const { paginatedItems, PaginationComponent } = usePagination(displayMusicas, 24);

  // If selected folder is removed or empty, reset
  useEffect(() => {
    if (selectedFolder && !groups.some(g => g.name === selectedFolder)) {
      setSelectedFolder(null);
    }
  }, [groups, selectedFolder]);

  // Avisa o usuário se ele tentar fechar a aba durante um download
  useEffect(() => {
    if (!downloading) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [downloading]);

  const handleCoverChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !id) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Selecione uma imagem vÃ¡lida.");
      return;
    }
    updateCover.mutate(
      { repertorioId: id, coverFile: file },
      {
        onSuccess: () => {
          toast.success("Capa atualizada!");
          queryClient.invalidateQueries({ queryKey: ["repertorio", id] });
        },
        onError: () => toast.error("Erro ao atualizar capa."),
      }
    );
  };

  const handleRemoveSingle = (musicaId: string, title: string) => {
    if (!id) return;
    removeSingle.mutate(
      { repertorioId: id, musicaId },
      {
        onSuccess: () => toast.success(`"${title}" removida do repertÃ³rio`),
        onError: () => toast.error("Erro ao remover mÃºsica"),
      }
    );
  };

  const handleRemoveFolder = (folder: string, musicaIds: string[]) => {
    if (!id) return;
    removeMultiple.mutate(
      { repertorioId: id, musicaIds },
      {
        onSuccess: () => toast.success(`Pasta "${folder}" removida do repertÃ³rio`),
        onError: () => toast.error("Erro ao remover pasta"),
      }
    );
  };

  const handleClearRepertorio = () => {
    if (!id || !confirm("Tem certeza que deseja remover TODAS as músicas deste repertório?")) return;
    clearRepertorio.mutate(id, {
      onSuccess: () => toast.success("Repertório limpo com sucesso"),
      onError: () => toast.error("Erro ao limpar repertório"),
    });
  };

  const runDownload = async (
    items: DownloadArchiveItem[],
    name: string,
    contextLabel: string
  ) => {
    setDownloadError(null);
    // IMPORTANTE: abrir o seletor "Salvar como…" ANTES de qualquer await,
    // senão o navegador rejeita por falta de user activation.
    let fileHandle: any = null;
    if (hasFileSystemAccess()) {
      try {
        const picked = await pickZipDestination(name);
        if (picked === "cancelled") return;
        fileHandle = picked;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Erro ao abrir seletor.");
        return;
      }
    }

    setDownloading(true);
    setDownloadDone(0);
    setDownloadTotal(items.length);
    setDownloadBytes(0);
    setDownloadStage("preparing");
    setDownloadCurrentFile("");
    let currentStage: DownloadStage = "preparing";
    try {
      const result = await downloadMultiple(
        items.map((it) => it.id),
        name,
        (progress) => {
          currentStage = progress.stage;
          setDownloadDone(progress.downloaded);
          setDownloadTotal(progress.total);
          setDownloadBytes(progress.bytesDownloaded);
          setDownloadStage(progress.stage);
          if (progress.currentFile) setDownloadCurrentFile(progress.currentFile);
        },
        fileHandle
      );

      if (!result) return;
      if (result.failed > 0) {
        toast.warning(
          `ZIP gerado com ${result.downloaded} arquivo(s). ${result.failed} falharam.`
        );
      } else {
        toast.success(`ZIP encaminhado para salvar. ${result.downloaded} faixa(s).`);
      }
    } catch (error) {
      const info = classifyDownloadError(error, currentStage);
      setDownloadError({ info, retry: { items, name, contextLabel } });
      toast.error(info.message, { duration: 8000 });
      void reportDownloadFailure({
        stage: currentStage,
        code: info.code,
        technicalMessage: info.technicalMessage,
        totalFiles: items.length,
        totalBytes: items.reduce((sum, item) => sum + (Number(item.fileSize) || 0), 0),
        directToDisk: Boolean(fileHandle),
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadAll = () => {
    if (!musicas?.length && !repertorio?.ready_zip_enabled) return;
    if (!hasAccess) {
      toast.error("Assine um plano para baixar repertórios.");
      navigate("/planos");
      return;
    }
    setPendingDownload({
      items: (musicas ?? []).map((m) => ({ id: m.id, fileSize: m.file_size })),
      wholeRepertoire: true,
      name: repertorio?.name ?? "repertorio",
      label: "o repertório completo",
    });
  };

  const handleDownloadFolder = (folder: string, tracks: Musica[]) => {
    if (!tracks.length) return;
    if (!hasAccess) {
      toast.error("Assine um plano para baixar pastas.");
      navigate("/planos");
      return;
    }
    setPendingDownload({
      items: tracks.map((m) => ({ id: m.id, fileSize: m.file_size })),
      name: `${repertorio?.name ?? "repertorio"}_${folder}`,
      label: `a pasta "${folder.split("/").pop()}"`,
    });
  };

  const downloadPlan = useMemo(() => {
    if (!pendingDownload) return null;
    const totalKnownBytes = pendingDownload.items.reduce(
      (s, it) => s + (Number(it.fileSize) > 0 ? Number(it.fileSize) : 0),
      0
    );
    const unknownCount = pendingDownload.items.filter((it) => !(Number(it.fileSize) > 0)).length;
    return {
      totalItems: pendingDownload.items.length,
      totalKnownBytes,
      unknownCount,
    };
  }, [pendingDownload]);

  const isLoading = loadingRep || loadingMusicas;

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-5">
          <div className="h-24 w-24 sm:h-28 sm:w-28 rounded-xl bg-muted animate-pulse" />
          <div className="flex-1 space-y-2 pt-1">
            <div className="h-8 w-48 rounded-md bg-muted animate-pulse" />
            <div className="h-4 w-32 rounded-md bg-muted animate-pulse" />
          </div>
        </div>
        <MusicGridSkeleton count={12} />
      </div>
    );
  }

  const renderMusicItems = (tracks: Musica[]) => {
    if (folderViewMode === "list") {
      return (
        <motion.div
          initial="hidden"
          animate="show"
          variants={{ show: { transition: { staggerChildren: 0.03 } } }}
          className="flex w-full min-w-0 max-w-full flex-col divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60 bg-card/40"
        >
          {tracks.map((t, i) => (
            <motion.div
              key={t.id}
              className="min-w-0 max-w-full overflow-hidden"
              variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
            >
              <MusicListRow musica={t} queueContext={displayMusicas} index={i} />
            </motion.div>
          ))}
        </motion.div>
      );
    }
    return (
      <motion.div
        initial="hidden"
        animate="show"
        variants={{ show: { transition: { staggerChildren: 0.04 } } }}
        className="grid w-full min-w-0 max-w-full grid-cols-2 gap-3 overflow-hidden sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-6"
      >
        {tracks.map((t) => (
          <motion.div
            key={t.id}
            className="min-w-0 max-w-full overflow-hidden"
            variants={{ hidden: { opacity: 0, y: 15 }, show: { opacity: 1, y: 0 } }}
          >
            <MusicCard
              id={t.id}
              title={t.title}
              artist={t.artist}
              coverUrl={t.cover_url}
              fileUrl={t.file_url}
              driveId={t.drive_id}
              queueContext={displayMusicas}
            />
          </motion.div>
        ))}
      </motion.div>
    );
  };


  return (
    <div className="min-w-0 max-w-full space-y-6 overflow-x-hidden">
      {errorRep ? (
        <ErrorState message="Erro ao carregar repertÃ³rio." onRetry={() => refetch()} />
      ) : (
        <>
          {/* Header with cover */}
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-5 text-center sm:text-left">
            <div className="group relative flex h-24 w-24 sm:h-28 sm:w-28 shrink-0 items-center justify-center rounded-xl bg-secondary border-2 border-dashed border-border overflow-hidden transition-colors cursor-default"
              aria-label="Capa do repertÃ³rio"
            >
              {repertorio?.cover_url ? (
                <img src={repertorio.cover_url} alt="Capa" className="h-full w-full object-cover" />
              ) : (
                <div className="flex flex-col items-center gap-1 text-muted-foreground transition-colors">
                  <Music2 className="h-5 w-5 sm:h-6 sm:w-6" />
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0 space-y-1 pt-1 w-full">
              <h1 className="text-xl sm:text-2xl font-bold text-foreground truncate">
                {repertorio?.name ?? "Carregando..."}
              </h1>
              <p className="text-sm text-muted-foreground">
                {repertorio?.description ?? `${musicas?.length ?? 0} Musicas Neste Repertório`}
              </p>
              <div className="flex items-center justify-center sm:justify-start gap-4 text-xs text-muted-foreground pt-1">
                <span className="flex items-center gap-1">
                  <Music2 className="h-3.5 w-3.5" />
                  {musicas?.length ?? 0} Musicas
                </span>
                {totalSize > 0 && (
                  <span className="flex items-center gap-1">
                    <HardDrive className="h-3.5 w-3.5" />
                    {formatFileSize(totalSize)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex min-w-0 items-center justify-between gap-3 overflow-hidden">
            <Button
              variant="ghost"
              size="sm"
              aria-label="Voltar"
              onClick={() => {
                if (navigationPath.length > 0) {
                  handleBreadcrumbClick(navigationPath.length - 2);
                } else {
                  navigate("/repertorios");
                }
              }}
            >
              <ArrowLeft className="mr-1 h-4 w-4" /> Voltar
            </Button>
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2 overflow-hidden">
              {((musicas?.length ?? 0) > 0 || repertorio?.ready_zip_enabled) && (
                <div className="flex min-w-0 items-center justify-end gap-2 overflow-hidden">
                  <Button
                    onClick={handleDownloadAll}
                    disabled={downloading}
                    size="sm"
                    aria-label="Baixar repertório completo"
                    className="min-w-0 max-w-[116px] px-2 sm:max-w-none sm:px-3"
                  >
                    <Download className="h-4 w-4 shrink-0 sm:mr-1" />
                    <span className="truncate sm:inline">
                      {downloading ? "Baixando..." : "Baixar tudo"}
                    </span>
                  </Button>
                </div>
              )}
            </div>
          </div>

          {(downloading || downloadError) && (
            <div className={`space-y-3 rounded-lg border p-3 sm:p-4 ${downloadError ? "border-destructive/40 bg-destructive/5" : "border-border bg-card"}`}>
              {downloadError && (
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-destructive">Download interrompido</p>
                    <p className="mt-1 text-sm text-muted-foreground">{downloadError.info.message}</p>
                    <p className="mt-1 text-xs text-muted-foreground">Código de diagnóstico: {downloadError.info.code}</p>
                  </div>
                  <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => setDownloadError(null)} aria-label="Fechar aviso">
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              )}
              <div className="flex items-center justify-between text-[10px] sm:text-sm text-muted-foreground gap-2">
                <span className="truncate">
                  {downloadStage === "preparing"
                    ? "Preparando download..."
                    : downloadStage === "downloading"
                    ? `Baixando ${downloadDone}/${downloadTotal}${downloadCurrentFile ? ` • ${downloadCurrentFile}` : ""}`
                    : "Finalizando ZIP..."}
                  {downloadBytes > 0 ? ` • ${formatFileSize(downloadBytes)}` : ""}
                </span>
                <span className="shrink-0">
                  {downloadTotal > 0 ? Math.round((downloadDone / downloadTotal) * 100) : 0}%
                </span>
              </div>
              <Progress
                value={downloadTotal > 0 ? (downloadDone / downloadTotal) * 100 : 0}
                className="h-1.5 sm:h-2"
              />
              <p className="text-[10px] sm:text-xs text-muted-foreground/80">
                ⚠️ Mantenha esta aba aberta e o computador ligado até o download concluir. Se o PC hibernar, o download será interrompido.
              </p>
              {downloadError && (
                <Button
                  size="sm"
                  onClick={() => {
                    const retry = downloadError.retry;
                    setDownloadError(null);
                    void runDownload(retry.items, retry.name, retry.contextLabel);
                  }}
                >
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Tentar novamente
                </Button>
              )}
            </div>
          )}

          <AlertDialog
            open={!!pendingDownload}
            onOpenChange={(open) => !open && setPendingDownload(null)}
          >
            <AlertDialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
              <AlertDialogHeader>
                <AlertDialogTitle>Confirmar download</AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-2 text-sm">
                    {pendingDownload && downloadPlan && (
                      <>
                        <p>
                          Você vai baixar <strong>{downloadPlan.totalItems}</strong>{" "}
                          música(s) de {pendingDownload.label}.
                        </p>
                        <p>
                          Tamanho estimado:{" "}
                          <strong>
                            {downloadPlan.totalKnownBytes > 0
                              ? formatFileSize(downloadPlan.totalKnownBytes)
                              : "—"}
                          </strong>
                          {downloadPlan.unknownCount > 0 &&
                            ` (+ ${downloadPlan.unknownCount} arquivo(s) sem tamanho informado)`}
                        </p>
                        <p className="text-muted-foreground">Escolha um ZIP pronto, grave direto no disco ou baixe partes menores conforme as opções disponíveis.</p>
                      </>
                    )}
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              {pendingDownload?.wholeRepertoire && repertorio?.ready_zip_enabled && (
                <Button disabled={openingReadyZip} onClick={async () => {
                  if (!id || !hasAccess) return;
                  setOpeningReadyZip(true);
                  try {
                    const url = await getReadyRepertoireZip(id);
                    window.location.assign(url);
                    setPendingDownload(null);
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Não foi possível abrir o ZIP pronto.");
                  } finally {
                    setOpeningReadyZip(false);
                  }
                }}>{openingReadyZip ? "Abrindo ZIP…" : "Baixar ZIP pronto"}</Button>
              )}
              {pendingDownload && <ArchivePartPicker items={pendingDownload.items} name={pendingDownload.name}
                onDownload={(items, name) => {
                  const { label } = pendingDownload;
                  setPendingDownload(null);
                  void runDownload(items, name, label);
                }} />}
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                {hasFileSystemAccess() && !!pendingDownload?.items.length && <AlertDialogAction
                  onClick={() => {
                    if (!pendingDownload) return;
                    const { items, name, label } = pendingDownload;
                    setPendingDownload(null);
                    runDownload(items, name, label);
                  }}
                >
                  Salvar ZIP direto no disco
                </AlertDialogAction>}
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          {isLoading ? (
            <MusicGridSkeleton count={6} />
          ) : (musicas?.length ?? 0) > 0 ? (
              <div className="min-w-0 max-w-full space-y-6 overflow-hidden">
              <div className="mb-6 min-w-0 max-w-full space-y-4 overflow-hidden">
                {/* Breadcrumbs */}
                <div className="flex min-w-0 max-w-full items-center gap-1 overflow-hidden pb-2 text-xs text-muted-foreground">
                  <button 
                    onClick={() => handleBreadcrumbClick(-1)}
                    className={`flex shrink-0 items-center gap-1 whitespace-nowrap transition-colors hover:text-primary ${navigationPath.length === 0 ? 'text-primary font-bold' : ''}`}
                  >
                    <FolderOpen className="h-3 w-3" />
                    Raiz
                  </button>
                  {navigationPath.map((part, i) => (
                    <div key={i} className="flex min-w-0 items-center gap-1 overflow-hidden">
                      <ChevronRight className="h-3 w-3 shrink-0" />
                      <button 
                        onClick={() => handleBreadcrumbClick(i)}
                        className={`min-w-0 truncate transition-colors hover:text-primary ${i === navigationPath.length - 1 ? 'text-primary font-bold' : ''}`}
                      >
                        {part}
                      </button>
                    </div>
                  ))}
                </div>

                {/* Subfolders */}
                {currentLevelFolders.length > 0 && (
                  <>
                    {/* View mode toggle */}
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => handleSetFolderViewMode("grid")}
                        aria-label="Visualizar em grade"
                        aria-pressed={folderViewMode === "grid"}
                        className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
                          folderViewMode === "grid"
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <LayoutGrid className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetFolderViewMode("list")}
                        aria-label="Visualizar em lista"
                        aria-pressed={folderViewMode === "list"}
                        className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
                          folderViewMode === "list"
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <List className="h-4 w-4" />
                      </button>
                    </div>

                    <div
                      className={
                        folderViewMode === "grid"
                          ? "grid w-full min-w-0 max-w-full grid-cols-2 gap-3 overflow-hidden sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"
                          : "flex w-full min-w-0 max-w-full flex-col gap-2 overflow-hidden"
                      }
                    >
                      {currentLevelFolders.map((folder) => {
                        const folderName = folder.split('/').pop() || folder;
                        const isSelected = selectedFolder === folder;
                        const hasFiles = groups.some(g => g.name === folder);
                        const count = groups.find(g => g.name === folder)?.musicas.length;

                        return (
                          <div key={folder} className="group relative min-w-0 overflow-hidden">
                            <Button
                              variant="outline"
                              className={`h-auto w-full min-w-0 justify-start gap-2 border-dashed px-3 py-3 transition-all hover:border-primary/50 hover:bg-primary/5 ${
                                isSelected ? "border-primary bg-primary/10" : ""
                              }`}
                              onClick={() => handleFolderClick(folder)}
                            >
                              <FolderOpen className={`h-4 w-4 shrink-0 ${isSelected ? "text-primary" : "text-muted-foreground group-hover:text-primary"}`} />
                              {folderViewMode === "grid" ? (
                                <div className="flex min-w-0 flex-1 flex-col items-start overflow-hidden">
                                  <span className="text-sm font-medium truncate w-full text-left">
                                    {folderName}
                                  </span>
                                  {hasFiles && (
                                    <span className="text-[10px] text-muted-foreground">
                                      {count} músicas
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <>
                                  <span className="min-w-0 flex-1 whitespace-normal break-words text-left text-sm font-medium">
                                    {folderName}
                                  </span>
                                  {hasFiles && (
                                    <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
                                      {count} músicas
                                    </span>
                                  )}
                                </>
                              )}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              <div className="min-w-0 max-w-full space-y-3 overflow-hidden">
                <div className="flex min-w-0 max-w-full items-center justify-between gap-3 overflow-hidden">
                  <h3 className="text-sm font-semibold flex items-center gap-2 min-w-0 flex-1">
                    {selectedFolder ? (
                      <>
                        <Music2 className="h-4 w-4 text-primary shrink-0" />
                        <span className="truncate">Músicas em {selectedFolder.split('/').pop()}</span>
                      </>
                    ) : navigationPath.length === 0 ? (
                      <>
                        <Music2 className="h-4 w-4 text-primary shrink-0" />
                        <span className="truncate">Músicas na Raiz</span>
                      </>
                    ) : (
                      <>
                        <FolderOpen className="h-4 w-4 text-muted-foreground shrink-0" />
                        <span className="truncate">Selecione uma subpasta acima</span>
                      </>
                    )}
                  </h3>
                  <div className="flex min-w-0 shrink-0 items-center gap-1.5">
                    {paginatedItems.length > 0 && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSetFolderViewMode("grid")}
                          aria-label="Visualizar em grade"
                          aria-pressed={folderViewMode === "grid"}
                          className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
                            folderViewMode === "grid"
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <LayoutGrid className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetFolderViewMode("list")}
                          aria-label="Visualizar em lista"
                          aria-pressed={folderViewMode === "list"}
                          className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
                            folderViewMode === "list"
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <List className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                    {selectedFolder && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleDownloadFolder(selectedFolder, displayMusicas)}
                        disabled={downloading}
                        className="h-8 max-w-[118px] px-2 sm:max-w-none sm:px-3"
                      >
                        {downloading ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin sm:mr-1" />
                        ) : (
                          <Download className="h-3.5 w-3.5 shrink-0 sm:mr-1" />
                        )}
                        <span className="truncate">Baixar pasta</span>
                      </Button>
                    )}
                  </div>
                </div>
                
                {paginatedItems.length > 0 ? (
                  <>
                    {renderMusicItems(paginatedItems)}
                    <PaginationComponent />
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground py-8 text-center italic">
                    Nenhuma música nesta seção.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <EmptyState icon={Music2} title="Nenhuma mÃºsica neste repertÃ³rio ainda." />
          )}
        </>
      )}
    </div>
  );
};

export default RepertorioPage;

