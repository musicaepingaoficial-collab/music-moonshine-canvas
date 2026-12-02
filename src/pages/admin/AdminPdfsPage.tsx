import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Archive, ExternalLink, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { usePdfs, type Pdf } from "@/hooks/usePdfs";

interface FormState {
  id?: string;
  title: string;
  description: string;
  author: string;
  price: string;
  active: boolean;
  cover_url: string | null;
  drive_file_id: string;
  file_size_gb: string;
}

const empty: FormState = {
  title: "", description: "", author: "", price: "", active: true,
  cover_url: null, drive_file_id: "", file_size_gb: "",
};

function extractDriveFileId(value: string) {
  const trimmed = value.trim();
  const fromPath = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/)?.[1];
  if (fromPath) return fromPath;
  try {
    const url = new URL(trimmed);
    return url.searchParams.get("id") || trimmed;
  } catch {
    return trimmed;
  }
}

const bytesToGb = (bytes: number) => bytes ? (bytes / 1024 ** 3).toFixed(2) : "";
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Não foi possível salvar o repertório";

export default function AdminPdfsPage() {
  const { data: products, isLoading } = usePdfs({ adminMode: true });
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(empty);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const openNew = () => { setForm(empty); setCoverFile(null); setOpen(true); };
  const openEdit = (product: Pdf) => {
    setForm({
      id: product.id, title: product.title, description: product.description ?? "",
      author: product.author ?? "", price: String(product.price), active: product.active,
      cover_url: product.cover_url, drive_file_id: product.drive_file_id,
      file_size_gb: bytesToGb(product.file_size),
    });
    setCoverFile(null);
    setOpen(true);
  };

  const handleSave = async () => {
    const driveFileId = extractDriveFileId(form.drive_file_id);
    const price = Number(form.price.replace(",", "."));
    const sizeGb = Number(form.file_size_gb.replace(",", "."));
    if (!form.title.trim()) return toast.error("Informe o nome do repertório");
    if (!driveFileId || driveFileId.includes("/")) return toast.error("Informe um link ou ID válido do Google Drive");
    if (!Number.isFinite(price) || price <= 0) return toast.error("O preço precisa ser maior que zero");
    if (!Number.isFinite(sizeGb) || sizeGb <= 0) return toast.error("Informe o tamanho aproximado do ZIP");

    setSaving(true);
    try {
      let coverUrl = form.cover_url;
      if (coverFile) {
        const extension = coverFile.name.split(".").pop();
        const path = `${crypto.randomUUID()}.${extension}`;
        const { error } = await supabase.storage.from("pdf-covers").upload(path, coverFile, { upsert: false });
        if (error) throw error;
        coverUrl = supabase.storage.from("pdf-covers").getPublicUrl(path).data.publicUrl;
      }

      const payload = {
        title: form.title.trim(), description: form.description.trim() || null,
        author: form.author.trim() || null, price, active: form.active, cover_url: coverUrl,
        drive_file_id: driveFileId, file_size: Math.round(sizeGb * 1024 ** 3),
        file_path: null, access_type: "paid" as const,
      };
      const result = form.id
        ? await supabase.from("pdfs").update(payload).eq("id", form.id)
        : await supabase.from("pdfs").insert(payload);
      if (result.error) throw result.error;
      toast.success("Repertório ZIP salvo");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["pdfs"] });
    } catch (error: unknown) {
      toast.error(errorMessage(error));
    } finally { setSaving(false); }
  };

  const handleDelete = async (product: Pdf) => {
    if (!confirm(`Excluir o repertório "${product.title}"? O arquivo continuará no Google Drive.`)) return;
    const { error } = await supabase.from("pdfs").delete().eq("id", product.id);
    if (error) return toast.error(error.message || "Não foi possível excluir");
    toast.success("Repertório excluído do catálogo");
    qc.invalidateQueries({ queryKey: ["pdfs"] });
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-4 mb-6">
        <div><h1 className="text-2xl font-bold">Repertórios Atualizados</h1><p className="text-sm text-muted-foreground">Venda arquivos ZIP hospedados no Google Drive</p></div>
        <Button onClick={openNew}><Plus className="h-4 w-4 mr-1" /> Novo repertório</Button>
      </div>
      {isLoading ? <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin" /></div>
        : !products?.length ? <Card className="p-10 text-center text-muted-foreground">Nenhum repertório ZIP cadastrado.</Card>
        : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{products.map((product) => (
          <Card key={product.id} className="overflow-hidden">
            <div className="aspect-[3/4] bg-muted relative">
              {product.cover_url ? <img src={product.cover_url} alt={product.title} className="w-full h-full object-cover" /> : <div className="flex items-center justify-center h-full"><Archive className="h-12 w-12 text-muted-foreground/40" /></div>}
              <Badge className="absolute top-2 left-2" variant={product.active ? "default" : "secondary"}>{product.active ? "Ativo" : "Inativo"}</Badge>
            </div>
            <div className="p-4 space-y-2">
              <h3 className="font-semibold line-clamp-1">{product.title}</h3><p className="text-xs text-muted-foreground">ZIP · {bytesToGb(product.file_size)} GB</p>
              <div className="flex items-center justify-between"><Badge variant="outline">R$ {Number(product.price).toFixed(2).replace(".", ",")}</Badge><div className="flex gap-1">
                <Button size="icon" variant="ghost" title="Abrir no Drive" asChild><a href={`https://drive.google.com/file/d/${product.drive_file_id}/view`} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /></a></Button>
                <Button size="icon" variant="ghost" onClick={() => openEdit(product)}><Pencil className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" onClick={() => handleDelete(product)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
              </div></div>
            </div>
          </Card>
        ))}</div>}

      <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{form.id ? "Editar repertório ZIP" : "Novo repertório ZIP"}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div><Label>Nome do repertório *</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div><Label>Artista ou categoria</Label><Input value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} /></div>
          <div><Label>Descrição</Label><Textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div><Label>Capa</Label><Input type="file" accept="image/*" onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)} /></div>
          <div><Label>Link ou ID do arquivo no Google Drive *</Label><Input value={form.drive_file_id} onChange={(e) => setForm({ ...form, drive_file_id: e.target.value })} placeholder="https://drive.google.com/file/d/.../view" /><p className="text-xs text-muted-foreground mt-1">O ZIP deve estar compartilhado como “qualquer pessoa com o link”.</p></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Tamanho aproximado (GB) *</Label><Input inputMode="decimal" value={form.file_size_gb} onChange={(e) => setForm({ ...form, file_size_gb: e.target.value })} placeholder="10,5" /></div>
            <div><Label>Preço (R$) *</Label><Input inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="47,00" /></div>
          </div>
          <div className="flex items-center justify-between rounded-lg border p-3"><div><Label>Ativo</Label><p className="text-xs text-muted-foreground">Exibir para os clientes</p></div><Switch checked={form.active} onCheckedChange={(active) => setForm({ ...form, active })} /></div>
        </div>
        <DialogFooter><Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button><Button onClick={handleSave} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Salvar</Button></DialogFooter>
      </DialogContent></Dialog>
    </div>
  );
}
