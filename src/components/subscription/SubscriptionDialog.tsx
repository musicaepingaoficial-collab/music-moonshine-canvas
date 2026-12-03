import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Check, Crown, Loader2, LogOut } from "lucide-react";
import { CheckoutForm } from "./CheckoutForm";

interface Plano {
  id: string;
  name: string;
  slug: string;
  price: number;
  duration_days: number | null;
  description: string | null;
}

interface SubscriptionDialogProps {
  open: boolean;
  onPaymentCompleted: () => void;
  onSignOut?: () => void;
  initialPlanSlug?: string | null;
  prefill?: { fullName?: string; cpf?: string; email?: string; whatsapp?: string };
}

export function SubscriptionDialog({ open, onPaymentCompleted, onSignOut, initialPlanSlug, prefill }: SubscriptionDialogProps) {
  const [selectedPlan, setSelectedPlan] = useState<Plano | null>(null);
  const queryClient = useQueryClient();

  const { data: planos, isLoading } = useQuery<Plano[]>({
    queryKey: ["planos", "subscription-dialog"],
    queryFn: async () => {
      const { data, error } = await (supabase.from("planos" as any) as any)
        .select("*")
        .eq("active", true)
        .in("slug", ["mensal", "anual"])
        .order("price", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Plano[];
    },
    enabled: open,
    staleTime: 5 * 60 * 1000,
  });

  // Auto-select plan from initialPlanSlug
  useEffect(() => {
    if (initialPlanSlug && planos && !selectedPlan) {
      const found = planos.find((p) => p.slug === initialPlanSlug);
      if (found) setSelectedPlan(found);
    }
  }, [initialPlanSlug, planos, selectedPlan]);

  const handlePaymentSuccess = () => {
    queryClient.invalidateQueries({ queryKey: ["assinatura"] });
    queryClient.invalidateQueries({ queryKey: ["profile"] });
    onPaymentCompleted();
  };

  const getDurationLabel = (days: number | null) => {
    if (days === null) return "Acesso sem vencimento";
    if (days === 30) return "30 dias";
    if (days === 90) return "3 meses";
    return `${days} dias`;
  };

  const isHighlighted = (slug: string) => slug === "anual";

  return (
    <Dialog open={open}>
      <DialogContent
        className="max-h-[92dvh] max-w-3xl overflow-y-auto [&>button]:hidden"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        {onSignOut && (
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={onSignOut} className="gap-2">
              <LogOut className="h-4 w-4" />
              Sair
            </Button>
          </div>
        )}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-12 gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground animate-pulse">Carregando planos...</p>
          </div>
        ) : selectedPlan ? (
          <CheckoutForm
            planSlug={selectedPlan.slug}
            planName={selectedPlan.name}
            planPrice={selectedPlan.price}
            onBack={() => {
              if (initialPlanSlug) {
                onPaymentCompleted();
              } else {
                setSelectedPlan(null);
              }
            }}
            onSuccess={handlePaymentSuccess}
            prefill={prefill}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="text-center text-xl">Escolha seu plano</DialogTitle>
              <DialogDescription className="text-center">
                Escolha entre 30 dias ou 1 ano de acesso completo à plataforma.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-5">
              <div className="mx-auto grid max-w-2xl gap-4 sm:grid-cols-2">
                {planos?.map((plano) => {
                  const highlighted = isHighlighted(plano.slug);
                  return (
                    <div
                      key={plano.id}
                      className={`relative flex flex-col rounded-xl border p-4 transition-all ${
                        highlighted
                          ? "border-primary bg-primary/5 shadow-md shadow-primary/10"
                          : "border-border bg-card"
                      }`}
                    >
                      {highlighted && (
                        <Badge className="absolute -top-2.5 left-1/2 -translate-x-1/2 gap-1 bg-primary text-primary-foreground text-[10px]">
                          <Crown className="h-3 w-3" />
                          Melhor custo-benefício
                        </Badge>
                      )}
                      <h3 className="font-bold text-foreground">{plano.name}</h3>
                      <p className="text-xs text-muted-foreground">{getDurationLabel(plano.duration_days)}</p>
                      <div className="mt-3">
                        <span className="text-2xl font-extrabold text-foreground">
                          R$ {plano.price.toFixed(2).replace(".", ",")}
                        </span>
                        {plano.slug === "anual" && (
                          <p className="mt-1 text-xs font-medium text-primary">
                            Equivale a R$ {(plano.price / 12).toFixed(2).replace(".", ",")} por mês
                          </p>
                        )}
                      </div>
                      <ul className="mt-4 flex-1 space-y-2.5">
                        <li className="flex items-center gap-1.5 text-xs text-foreground">
                          <Check className="h-3.5 w-3.5 text-primary" />
                          Downloads ilimitados
                        </li>
                        <li className="flex items-center gap-1.5 text-xs text-foreground">
                          <Check className="h-3.5 w-3.5 text-primary" />
                          Baixar pastas e repertórios
                        </li>
                        <li className="flex items-center gap-1.5 text-xs text-foreground">
                          <Check className="h-3.5 w-3.5 text-primary" />
                          Player para ouvir antes de baixar
                        </li>
                        <li className="flex items-center gap-1.5 text-xs text-foreground">
                          <Check className="h-3.5 w-3.5 text-primary" />
                          Acesso pelo celular e computador
                        </li>
                      </ul>
                      <Button
                        className="mt-4 w-full"
                        size="sm"
                        variant={highlighted ? "default" : "outline"}
                        onClick={() => setSelectedPlan(plano)}
                      >
                        Escolher plano {plano.slug === "anual" ? "anual" : "mensal"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
