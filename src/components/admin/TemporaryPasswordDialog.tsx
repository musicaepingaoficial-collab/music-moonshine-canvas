import { useState } from "react";
import { Check, Copy, KeyRound, Loader2, Mail, MessageCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

interface TemporaryPasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: { id: string; name?: string | null; email: string; whatsapp?: string | null } | null;
}

interface TemporaryPasswordResult {
  temporary_password: string;
  email: string;
  email_sent: boolean;
  warning?: string | null;
}

export function TemporaryPasswordDialog({ open, onOpenChange, user }: TemporaryPasswordDialogProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TemporaryPasswordResult | null>(null);
  const [copied, setCopied] = useState(false);

  const close = (next: boolean) => {
    if (loading) return;
    if (!next) {
      setResult(null);
      setCopied(false);
    }
    onOpenChange(next);
  };

  const generate = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("admin-temporary-password", {
        body: { target_user_id: user.id },
      });
      if (error) throw error;
      if (!data?.temporary_password) throw new Error(data?.error || "Resposta inválida do servidor");
      setResult(data as TemporaryPasswordResult);
      if (data.email_sent) toast.success(`Senha temporária enviada para ${user.email}.`);
      else toast.warning(data.warning || "Envie a senha manualmente ao cliente.");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar a senha temporária.");
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.temporary_password);
    setCopied(true);
    toast.success("Senha copiada.");
  };

  const whatsappUrl = result && user?.whatsapp
    ? `https://wa.me/${user.whatsapp.replace(/\D/g, "").replace(/^((?!55).)/, "55$1")}?text=${encodeURIComponent(`Olá${user.name ? ` ${user.name.split(" ")[0]}` : ""}! Sua senha temporária do Música e Pinga é: ${result.temporary_password}\n\nAcesse: https://musicaepinga.com.br/login\nAo entrar, você poderá trocar a senha ou continuar usando esta.`)}`
    : null;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5" /> Senha temporária</DialogTitle>
          <DialogDescription>
            {result
              ? "Copie a senha agora. Por segurança, ela não será armazenada nem exibida novamente."
              : <>Será criada uma nova senha para <strong>{user?.email}</strong>. A senha atual deixará de funcionar imediatamente.</>}
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-4">
            <div className="flex gap-2">
              <Input readOnly value={result.temporary_password} className="font-mono text-lg font-bold" />
              <Button type="button" variant="outline" size="icon" onClick={copy} aria-label="Copiar senha">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
            <div className={`rounded-lg border p-3 text-sm ${result.email_sent ? "border-emerald-500/30 bg-emerald-500/10" : "border-amber-500/30 bg-amber-500/10"}`}>
              <div className="flex items-center gap-2 font-medium"><Mail className="h-4 w-4" /> {result.email_sent ? "E-mail enviado com sucesso" : "E-mail não enviado"}</div>
              {!result.email_sent && <p className="mt-1 text-muted-foreground">{result.warning}</p>}
            </div>
            {whatsappUrl && <Button className="w-full gap-2" variant="outline" asChild><a href={whatsappUrl} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /> Enviar também pelo WhatsApp</a></Button>}
          </div>
        ) : (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
            Esta ação redefine a senha do cliente. Confirme apenas se ele solicitou ajuda para acessar a conta.
          </div>
        )}

        <DialogFooter>
          {result ? <Button onClick={() => close(false)}>Concluir</Button> : <>
            <Button variant="outline" onClick={() => close(false)} disabled={loading}>Cancelar</Button>
            <Button onClick={generate} disabled={loading}>{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Criar e enviar senha"}</Button>
          </>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
