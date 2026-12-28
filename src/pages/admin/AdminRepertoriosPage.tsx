import { useState, useRef } from "react";
import { useRepertorios, useCreateRepertorio, useDeleteRepertorio, useRepertorioMusicas, useAddMusicasToRepertorio, useRemoveMusicaFromRepertorio, useUpdateRepertorio, useClearRepertorio } from "@/hooks/useRepertorios";
import { useMusicas } from "@/hooks/useMusics";
import { repertoireCoverImage } from "@/lib/repertoireCovers";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogClose } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { ErrorState } from "@/components/ui/ErrorState";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Plus, Trash2, Music2, FolderOpen, Search, Image as ImageIcon, HardDrive, Folder, Edit2, Check, X, Star, Eraser } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";

const AdminRepertoriosPage = () => {
  const { data: repertorios, isLoading, error, refetch } = useRepertorios();
  const createRep = useCreateRepertorio();
  const deleteRep = useDeleteRepertorio();
  const updateRep = useUpdateRepertorio();
  const clearRep = useClearRepertorio();

  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [selectedRepId, setSelectedRepId] = useState<string | null>(null);

  // States for editing
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editCoverFile, setEditCoverFile] = useState<File | null>(null);
  const [editCoverPreview, setEditCoverPreview] = useState<string | null>(null);
  const [editFeatured, setEditFeatured] = useState(false);
  const [editReadyZip, setEditReadyZip] = useState(false);
  const [editBadgeText, setEditBadgeText] = useState("");
  const [editBadgeBg, setEditBadgeBg] = useState("#e11d48");
  const [editBadgeFg, setEditBadgeFg] = useState("#ffffff");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setCoverFile(file);
      setCoverPreview(URL.createObjectURL(file));
    }
  };

  const handleEditFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setEditCoverFile(file);
      setEditCoverPreview(URL.createObjectURL(file));
    }
  };

  const handleCreate = async () => {
    if (!newName.trim()) return;
    try {
      await createRep.mutateAsync({ 
        name: newName.trim(), 
        description: newDesc.trim() || undefined,
        coverFile: coverFile || undefined
      });
      setNewName("");
      setNewDesc("");
      setCoverFile(null);
      setCoverPreview(null);
      toast.success("Repertório criado!");
    } catch {
      toast.error("Erro ao criar repertório.");
    }
  };

  const handleStartEdit = (r: any) => {
    setEditingId(r.id);
    setEditName(r.name);
    setEditDesc(r.description || "");
    setEditCoverPreview(r.cover_url);
    setEditFeatured(r.featured || false);
    setEditReadyZip(Boolean(r.ready_zip_enabled));
    setEditBadgeText(r.badge_text || "");
    setEditBadgeBg(r.badge_bg_color || "#e11d48");
    setEditBadgeFg(r.badge_text_color || "#ffffff");
    setEditCoverFile(null);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditCoverFile(null);
    setEditCoverPreview(null);
  };

  const handleSaveEdit = async (id: string) => {
    if (!editName.trim()) return;
    try {
      await updateRep.mutateAsync({
        repertorioId: id,
        name: editName.trim(),
        description: editDesc.trim(),
        coverFile: editCoverFile || undefined,
        featured: editFeatured,
        ready_zip_enabled: editReadyZip,
        badge_text: editBadgeText.trim() || null,
        badge_bg_color: editBadgeBg,
        badge_text_color: editBadgeFg,
      });
      setEditingId(null);
      toast.success("Repertório atualizado!");
    } catch {
      toast.error("Erro ao atualizar repertório.");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Tem certeza que deseja excluir este repertório?")) return;
    try {
      await deleteRep.mutateAsync(id);
      toast.success("Repertório excluído!");
    } catch {
      toast.error("Erro ao excluir.");
    }
  };

  const handleClear = async (id: string, name: string) => {
    if (!confirm(`Tem certeza que deseja limpar TODAS as músicas do repertório "${name}"?`)) return;
    try {
      await clearRep.mutateAsync(id);
      toast.success("Repertório limpo!");
    } catch {
      toast.error("Erro ao limpar.");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Repertórios</h1>
        <p className="text-sm text-muted-foreground">Crie e gerencie repertórios de músicas</p>
      </div>

      {error && <ErrorState message="Erro ao carregar repertórios." onRetry={() => refetch()} />}

      {/* Create new */}
      <Card className="border-0">
        <CardHeader className="pb-3">
          <h2 className="text-sm font-semibold text-foreground">Novo repertório</h2>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              placeholder="Nome (ex: Repertório Abril 2026)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              aria-label="Nome do repertório"
            />
            <Input
              placeholder="Descrição (opcional)"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              aria-label="Descrição do repertório"
            />
          </div>
          
          <div className="flex flex-wrap items-end gap-4">
            <div className="flex-1 min-w-[200px]">
              <label className="text-xs font-medium text-muted-foreground mb-1 block">
                Capa do repertório (Proporção sugerida: 2:3 ou 4:6 - estilo Netflix)
              </label>
              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full justify-start h-10 border-dashed"
                >
                  <ImageIcon className="mr-2 h-4 w-4" />
                  {coverFile ? coverFile.name : "Selecionar capa..."}
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileChange}
                />
                {coverPreview && (
                  <div className="h-10 w-7 rounded border overflow-hidden bg-muted">
                    <img src={coverPreview} alt="Preview" className="h-full w-full object-cover" />
                  </div>
                )}
              </div>
            </div>
            
            <Button onClick={handleCreate} disabled={createRep.isPending || !newName.trim()} className="h-10 px-6">
              <Plus className="mr-1 h-4 w-4" /> Criar Repertório
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* List */}
      <Card className="border-0">
        <CardContent className="pt-6">
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (repertorios?.length ?? 0) === 0 ? (
            <EmptyState icon={FolderOpen} title="Nenhum repertório criado ainda." />
          ) : (
            <div className="overflow-x-auto">
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Capa</TableHead>
                      <TableHead>Nome</TableHead>
                      <TableHead>Destaque</TableHead>
                      <TableHead>Descrição</TableHead>
                      <TableHead>Músicas</TableHead>
                      <TableHead>Criado</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {repertorios!.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell>
                          {editingId === r.id ? (
                            <div className="flex flex-col items-center gap-2">
                              <div 
                                className="h-16 w-11 rounded border overflow-hidden bg-muted cursor-pointer relative group"
                                onClick={() => editFileInputRef.current?.click()}
                              >
                                {editCoverPreview ? (
                                  <img src={editCoverPreview} alt="Edit preview" className="h-full w-full object-cover" />
                                ) : (
                                  <div className="h-full w-full flex items-center justify-center">
                                    <ImageIcon className="h-5 w-5 text-muted-foreground" />
                                  </div>
                                )}
                                <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                  <Edit2 className="h-4 w-4 text-white" />
                                </div>
                              </div>
                              <input
                                ref={editFileInputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={handleEditFileChange}
                              />
                            </div>
                          ) : r.cover_url ? (
                            <div className="h-14 w-10 rounded border overflow-hidden bg-muted">
                              <img {...repertoireCoverImage(r.cover_url, "128px")} alt={r.name} className="h-full w-full object-cover" />
                            </div>
                          ) : (
                            <div className="h-14 w-10 rounded border flex items-center justify-center bg-muted text-muted-foreground">
                              <ImageIcon className="h-5 w-5" />
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="font-medium text-foreground">
                          {editingId === r.id ? (
                            <Input 
                              value={editName} 
                              onChange={(e) => setEditName(e.target.value)} 
                              className="h-8"
                            />
                          ) : r.name}
                        </TableCell>
                        <TableCell>
                          {editingId === r.id ? (
                            <div className="flex flex-col gap-2">
                              <label className="flex items-center gap-2 text-xs">
                                <Checkbox checked={editReadyZip} onCheckedChange={checked => setEditReadyZip(checked === true)} />
                                ZIP pronto
                              </label>
                              <p className="text-xs text-muted-foreground">Arquivo em <code className="break-all">repertorio-zips/{r.id}.zip</code></p>
                              <div className="flex items-center gap-2">
                              <Checkbox 
                                id={`edit-featured-${r.id}`}
                                checked={editFeatured} 
                                onCheckedChange={(checked) => setEditFeatured(!!checked)} 
                              />
                              <label htmlFor={`edit-featured-${r.id}`} className="text-xs">Destaque</label>
                              </div>
                            </div>
                          ) : r.featured ? (
                            <Badge className="bg-amber-500 hover:bg-amber-600">
                              <Star className="mr-1 h-3 w-3 fill-current" /> Destaque
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground text-xs">Não</span>
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {editingId === r.id ? (
                            <div className="space-y-2 min-w-[220px]">
                              <Input
                                value={editDesc}
                                onChange={(e) => setEditDesc(e.target.value)}
                                className="h-8"
                                placeholder="Descrição"
                              />
                              <div className="border-t pt-2 space-y-1.5">
                                <label className="text-[10px] font-semibold uppercase text-muted-foreground">Tarja (vazio = sem tarja)</label>
                                <Input
                                  value={editBadgeText}
                                  onChange={(e) => setEditBadgeText(e.target.value)}
                                  className="h-8"
                                  placeholder="Ex: Sem Vinheta"
                                  maxLength={30}
                                />
                                <div className="flex items-center gap-2">
                                  <label className="text-[10px] text-muted-foreground">Fundo</label>
                                  <input type="color" value={editBadgeBg} onChange={(e) => setEditBadgeBg(e.target.value)} className="h-7 w-10 rounded border cursor-pointer" />
                                  <label className="text-[10px] text-muted-foreground ml-2">Texto</label>
                                  <input type="color" value={editBadgeFg} onChange={(e) => setEditBadgeFg(e.target.value)} className="h-7 w-10 rounded border cursor-pointer" />
                                </div>
                                {editBadgeText.trim() && (
                                  <div className="inline-block px-2 py-0.5 text-[10px] font-bold uppercase rounded-r-sm" style={{ background: editBadgeBg, color: editBadgeFg }}>
                                    {editBadgeText}
                                  </div>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <div>{r.description || "—"}</div>
                              {r.badge_text && (
                                <div className="inline-block px-1.5 py-0.5 text-[9px] font-bold uppercase rounded-r-sm" style={{ background: r.badge_bg_color || "#e11d48", color: r.badge_text_color || "#fff" }}>
                                  {r.badge_text}
                                </div>
                              )}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">{r.musica_count}</Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {new Date(r.created_at).toLocaleDateString("pt-BR")}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            {editingId === r.id ? (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleSaveEdit(r.id)}
                                  disabled={updateRep.isPending}
                                  className="text-green-600 hover:text-green-700 hover:bg-green-50"
                                >
                                  <Check className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={handleCancelEdit}
                                  className="text-red-600 hover:text-red-700 hover:bg-red-50"
                                >
                                  <X className="h-4 w-4" />
                                </Button>
                              </>
                            ) : (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleStartEdit(r)}
                                  aria-label="Editar repertório"
                                >
                                  <Edit2 className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setSelectedRepId(r.id)}
                                  aria-label="Gerenciar músicas"
                                >
                                  <Music2 className="mr-1 h-4 w-4" /> Músicas
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleClear(r.id, r.name)}
                                  disabled={clearRep.isPending}
                                  className="text-destructive hover:bg-destructive/10 border-destructive/20"
                                  title="Limpar todas as músicas"
                                >
                                  <Eraser className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  onClick={() => handleDelete(r.id)}
                                  disabled={deleteRep.isPending}
                                  aria-label="Excluir repertório"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="md:hidden space-y-4">
                {repertorios!.map((r) => (
                  <div key={r.id} className="rounded-lg border bg-card p-4 space-y-4">
                    <div className="flex gap-4">
                      <div className="h-20 w-14 shrink-0 rounded border overflow-hidden bg-muted">
                        {r.cover_url ? (
                          <img {...repertoireCoverImage(r.cover_url, "128px")} alt={r.name} className="h-full w-full object-cover" />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center">
                            <ImageIcon className="h-6 w-6 text-muted-foreground" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-bold text-sm truncate">{r.name}</h3>
                          {r.featured && <Star className="h-3 w-3 text-amber-500 fill-current shrink-0" />}
                        </div>
                        <p className="text-xs text-muted-foreground line-clamp-2 mt-1">{r.description || "Sem descrição"}</p>
                        <Badge variant="outline" className="mt-2 text-[10px]">{r.musica_count} músicas</Badge>
                      </div>
                    </div>
                    <div className="flex justify-between items-center pt-2 border-t gap-1">
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => handleStartEdit(r)}><Edit2 className="h-4 w-4"/></Button>
                        <Button variant="outline" size="sm" className="text-[10px] h-8 px-2" onClick={() => setSelectedRepId(r.id)}><Music2 className="h-3 w-3 mr-1"/> Músicas</Button>
                      </div>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => handleClear(r.id, r.name)} className="text-destructive"><Eraser className="h-4 w-4"/></Button>
                        <Button variant="ghost" size="sm" onClick={() => handleDelete(r.id)} className="text-destructive"><Trash2 className="h-4 w-4"/></Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Music manager dialog */}
      {selectedRepId && (
        <MusicManagerDialog
          repertorioId={selectedRepId}
          onClose={() => setSelectedRepId(null)}
        />
      )}
    </div>
  );
};

function MusicManagerDialog({ repertorioId, onClose }: { repertorioId: string; onClose: () => void }) {
  const { data: repMusicas, isLoading: loadingRep } = useRepertorioMusicas(repertorioId);
  const { data: allMusicas, isLoading: loadingAll } = useMusicas();
  const addMusicas = useAddMusicasToRepertorio();
  const removeMusica = useRemoveMusicaFromRepertorio();

  const [search, setSearch] = useState("");
  const [folderSearch, setFolderSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const { data: drives } = useQuery({
    queryKey: ["admin-drives"],
    queryFn: async () => {
      const { data } = await supabase.from("google_drives").select("*");
      return data || [];
    }
  });

  const { data: folders } = useQuery({
    queryKey: ["available-folders", drives],
    queryFn: async () => {
      const { data } = await supabase.from("musicas").select("subfolder, drive_id").not("subfolder", "is", null);
      const uniqueFolders: { subfolder: string, drive_id: string }[] = [];
      const seen = new Set();
      data?.forEach(item => {
        const key = `${item.drive_id}|${item.subfolder}`;
        if (!seen.has(key)) {
          seen.add(key);
          uniqueFolders.push(item);
        }
      });
      return uniqueFolders;
    }
  });

  const repMusicaIds = new Set((repMusicas ?? []).map((m) => m.id));
  const drivesInRep = new Set((repMusicas ?? []).map((m) => m.drive_id).filter(Boolean));
  
  const foldersInRep = new Set();
  (repMusicas ?? []).forEach(m => {
    if (m.drive_id && m.subfolder) {
      foldersInRep.add(`${m.drive_id}|${m.subfolder}`);
    }
  });

  const available = (allMusicas ?? []).filter(
    (m) =>
      !repMusicaIds.has(m.id) &&
      (m.title.toLowerCase().includes(search.toLowerCase()) ||
        m.artist.toLowerCase().includes(search.toLowerCase()))
  );

  const handleAdd = async () => {
    if (selected.size === 0) return;
    try {
      await addMusicas.mutateAsync({ repertorioId, musicaIds: Array.from(selected) });
      setSelected(new Set());
      toast.success(`${selected.size} música(s) adicionada(s)!`);
    } catch {
      toast.error("Erro ao adicionar músicas.");
    }
  };

  const addAllFromDrive = async (driveId: string) => {
    try {
      let allDriveMusicaIds: string[] = [];
      let offset = 0;
      const limit = 1000;

      while (true) {
        const { data: driveMusicas, error } = await supabase
          .from("musicas")
          .select("id")
          .eq("drive_id", driveId)
          .range(offset, offset + limit - 1);
          
        if (error) throw error;
        if (!driveMusicas || driveMusicas.length === 0) break;
        
        allDriveMusicaIds.push(...driveMusicas.map(m => m.id));
        if (driveMusicas.length < limit) break;
        offset += limit;
      }

      if (allDriveMusicaIds.length > 0) {
        const idsToAdd = allDriveMusicaIds.filter(id => !repMusicaIds.has(id));
        if (idsToAdd.length === 0) {
          toast.info("Todas as músicas deste drive já estão no repertório.");
          return;
        }

        // Add in batches of 1000 to avoid request size limits
        const batchSize = 1000;
        let addedCount = 0;
        for (let i = 0; i < idsToAdd.length; i += batchSize) {
          const batch = idsToAdd.slice(i, i + batchSize);
          await addMusicas.mutateAsync({ repertorioId, musicaIds: batch });
          addedCount += batch.length;
        }
        
        toast.success(`${addedCount} música(s) do drive adicionada(s)!`);
      }
    } catch (error: any) {
      console.error("Erro ao adicionar drive:", error);
      toast.error("Erro ao adicionar músicas do drive.");
    }
  };

  const addAllFromFolder = async (driveId: string, subfolder: string) => {
    try {
      const { data: folderMusicas } = await supabase.from("musicas").select("id").eq("drive_id", driveId).eq("subfolder", subfolder);
      if (folderMusicas && folderMusicas.length > 0) {
        const idsToAdd = folderMusicas.map(m => m.id).filter(id => !repMusicaIds.has(id));
        if (idsToAdd.length === 0) {
          toast.info("Todas as músicas desta pasta já estão no repertório.");
          return;
        }
        await addMusicas.mutateAsync({ repertorioId, musicaIds: idsToAdd });
        toast.success(`${idsToAdd.length} música(s) da pasta adicionada(s)!`);
      }
    } catch {
      toast.error("Erro ao adicionar músicas da pasta.");
    }
  };

  const handleRemove = async (musicaId: string) => {
    try {
      await removeMusica.mutateAsync({ repertorioId, musicaId });
      toast.success("Música removida do repertório.");
    } catch {
      toast.error("Erro ao remover.");
    }
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const isLoading = loadingRep || loadingAll;

  return (
    <Dialog open onOpenChange={() => onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Gerenciar músicas do repertório</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-hidden flex flex-col gap-6">
          {/* Current songs */}
          <div className="shrink-0">
            <h3 className="text-sm font-semibold text-foreground mb-2">
              Músicas no repertório ({repMusicas?.length ?? 0})
            </h3>
            {isLoading ? (
              <Skeleton className="h-20 w-full" />
            ) : (repMusicas?.length ?? 0) === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">Nenhuma música adicionada.</p>
            ) : (
              <div className="space-y-1 max-h-32 overflow-y-auto pr-2">
                {repMusicas!.map((m) => (
                  <div key={m.id} className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2">
                    <span className="text-sm text-foreground">
                      {m.title} — <span className="text-muted-foreground">{m.artist}</span>
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemove(m.id)}
                      disabled={removeMusica.isPending}
                      aria-label={`Remover ${m.title}`}
                    >
                      <Trash2 className="h-3.3 w-3.5 text-destructive" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <Tabs defaultValue="individual" className="flex-1 overflow-hidden flex flex-col">
            <TabsList className="grid grid-cols-3 mb-4">
              <TabsTrigger value="individual">Músicas</TabsTrigger>
              <TabsTrigger value="pastas">Pastas</TabsTrigger>
              <TabsTrigger value="drives">Drives</TabsTrigger>
            </TabsList>

            <TabsContent value="individual" className="flex-1 overflow-hidden flex flex-col m-0">
              <div className="relative mb-3">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Buscar músicas..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-10"
                />
              </div>
              <div className="flex-1 overflow-y-auto pr-2 space-y-1">
                {available.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-10 text-center">
                    {search ? "Nenhuma música encontrada." : "Todas as músicas já estão no repertório."}
                  </p>
                ) : (
                  available.map((m) => (
                    <label
                      key={m.id}
                      className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-muted/50"
                    >
                      <Checkbox
                        checked={selected.has(m.id)}
                        onCheckedChange={() => toggleSelect(m.id)}
                      />
                      <span className="text-sm text-foreground">
                        {m.title} — <span className="text-muted-foreground">{m.artist}</span>
                      </span>
                    </label>
                  ))
                )}
              </div>
              <div className="pt-4 border-t flex justify-end gap-2 shrink-0">
                {selected.size > 0 && (
                  <Button size="sm" onClick={handleAdd} disabled={addMusicas.isPending}>
                    <Plus className="mr-1 h-4 w-4" /> Adicionar {selected.size} selecionada(s)
                  </Button>
                )}
              </div>
            </TabsContent>

            <TabsContent value="pastas" className="flex-1 overflow-y-auto pr-2 m-0">
              <div className="space-y-2">
                <div className="relative mb-3">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Filtrar pastas..."
                    value={folderSearch}
                    onChange={(e) => setFolderSearch(e.target.value)}
                    className="pl-10"
                  />
                </div>
                {folders?.filter(f => f.subfolder.toLowerCase().includes(folderSearch.toLowerCase())).length === 0 ? (
                  <EmptyState icon={Folder} title="Nenhuma pasta encontrada" />
                ) : (
                  folders?.filter(f => f.subfolder.toLowerCase().includes(folderSearch.toLowerCase())).map((f, i) => {
                    const drive = drives?.find(d => d.id === f.drive_id);
                    const isAlreadyIn = foldersInRep.has(`${f.drive_id}|${f.subfolder}`);
                    return (
                      <div key={i} className={`flex items-center justify-between p-3 rounded-lg border ${isAlreadyIn ? 'bg-muted opacity-60' : 'bg-card/50'}`}>
                        <div className="flex items-center gap-3 overflow-hidden">
                          <Folder className="h-5 w-5 text-primary shrink-0" />
                          <div className="overflow-hidden">
                            <p className="font-medium text-sm truncate" title={f.subfolder}>{f.subfolder}</p>
                            <p className="text-xs text-muted-foreground truncate">{drive?.name || "Drive Desconhecido"}</p>
                          </div>
                        </div>
                        <Button 
                          variant={isAlreadyIn ? "ghost" : "outline"} 
                          size="sm" 
                          onClick={() => !isAlreadyIn && addAllFromFolder(f.drive_id, f.subfolder)}
                          disabled={addMusicas.isPending || isAlreadyIn}
                        >
                          {isAlreadyIn ? <Check className="h-4 w-4 mr-1" /> : <Plus className="h-4 w-4 mr-1" />}
                          {isAlreadyIn ? "Já adicionada" : "Adicionar Tudo"}
                        </Button>
                      </div>
                    );
                  })
                )}
              </div>
            </TabsContent>

            <TabsContent value="drives" className="flex-1 overflow-y-auto pr-2 m-0">
              <div className="space-y-2">
                {drives?.length === 0 ? (
                  <EmptyState icon={HardDrive} title="Nenhum drive encontrado" />
                ) : (
                  drives?.map((d) => {
                    const isAlreadyIn = drivesInRep.has(d.id);
                    return (
                      <div key={d.id} className={`flex items-center justify-between p-3 rounded-lg border ${isAlreadyIn ? 'bg-muted opacity-60' : 'bg-card/50'}`}>
                        <div className="flex items-center gap-3">
                          <HardDrive className="h-5 w-5 text-primary" />
                          <span className="font-medium text-sm">{d.name}</span>
                        </div>
                        <Button 
                          variant={isAlreadyIn ? "ghost" : "outline"}
                          size="sm" 
                          onClick={() => !isAlreadyIn && addAllFromDrive(d.id)}
                          disabled={addMusicas.isPending || isAlreadyIn}
                        >
                          {isAlreadyIn ? <Check className="h-4 w-4 mr-1" /> : <Plus className="h-4 w-4 mr-1" />}
                          {isAlreadyIn ? "Já adicionado" : "Adicionar Tudo"}
                        </Button>
                      </div>
                    );
                  })
                )}
              </div>
            </TabsContent>
          </Tabs>
        </div>

        <div className="flex justify-end pt-4 border-t">
          <DialogClose asChild>
            <Button variant="outline" size="sm">Fechar</Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default AdminRepertoriosPage;
