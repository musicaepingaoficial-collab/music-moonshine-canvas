import { useEffect, useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useUser";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export function TemporaryPasswordPrompt() {
  const { user } = useAuth();
  const active = user?.user_metadata?.temporary_password_active === true;
  const [open, setOpen] = useState(active);
  const [changing, setChanging] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => setOpen(active), [active]);

  const clearTemporaryFlag = async (extra: Record<string, unknown>) => {
    const { error } = await supabase.auth.updateUser({
      data: {
        ...user?.user_metadata,
        temporary_password_active: false,
        ...extra,
      },
    });
    if (error) throw error;
  };

  const keepPassword = async () => {
    setLoading(true);
    try {
      await clearTemporaryFlag({ temporary_password_acknowledged_at: new Date().toISOString() });
      setOpen(false);
      toast.success("Você pode continuar usando a senha atual.");
    } catch {
      toast.error("Não foi possível confirmar sua escolha.");
    } finally {
      setLoading(false);
    }
  };

  const changePassword = async () => {
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) return toast.error("Use ao menos 8 caracteres, com letra e número.");
    if (password !== confirm) return toast.error("As senhas não coincidem.");
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password,
        data: {
          ...user?.user_metadata,
          temporary_password_active: false,
          temporary_password_changed_at: new Date().toISOString(),
        },
      });
      if (error) throw error;
      setOpen(false);
      setPassword("");
      setConfirm("");
      toast.success("Senha alterada com sucesso.");
    } catch {
      toast.error("Não foi possível alterar a senha.");
    } finally {
      setLoading(false);
    }
  };

  if (!active) return null;

  return (
    <Dialog open={open} onOpenChange={() => undefined}>
      <DialogContent
        className="sm:max-w-md [&>button]:hidden"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-primary" /> Você entrou com uma senha temporária</DialogTitle>
          <DialogDescription>Você pode criar uma senha pessoal agora ou continuar usando a senha recebida.</DialogDescription>
        </DialogHeader>
        {changing && <div className="space-y-4">
          <div className="space-y-2"><Label htmlFor="temp-new-password">Nova senha</Label><Input id="temp-new-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" /></div>
          <div className="space-y-2"><Label htmlFor="temp-confirm-password">Confirmar nova senha</Label><Input id="temp-confirm-password" type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="new-password" /></div>
          <p className="text-xs text-muted-foreground">Mínimo de 8 caracteres, incluindo letra e número.</p>
        </div>}
        <DialogFooter className="gap-2 sm:gap-0">
          {changing ? <>
            <Button variant="outline" onClick={() => setChanging(false)} disabled={loading}>Voltar</Button>
            <Button onClick={changePassword} disabled={loading}>{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar nova senha"}</Button>
          </> : <>
            <Button variant="outline" onClick={keepPassword} disabled={loading}>{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Continuar com esta senha"}</Button>
            <Button onClick={() => setChanging(true)} disabled={loading}>Criar nova senha</Button>
          </>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
