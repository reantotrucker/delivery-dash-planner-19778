import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MapPin, Phone, RefreshCw, Send, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useCompany } from "@/hooks/useCompany";
import { manausShort } from "@/lib/manausTime";
import {
  CHAMADO_DEFAULTS,
  Chamado,
  chamadoEndereco,
  chamadoEquipamento,
  technicalCallsRequest,
} from "@/lib/technicalCalls";

const KEY = ["chamados-tecnicos"];

export default function TechnicalCalls() {
  const { company } = useCompany();
  const isStock = company?.slug === "stock360";
  const queryClient = useQueryClient();

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: KEY,
    enabled: isStock,
    refetchInterval: 60000,
    queryFn: () => technicalCallsRequest<{ chamados: Chamado[]; total: number }>({ acao: "listar" }),
  });

  const enviar = useMutation({
    mutationFn: (c: Chamado) =>
      technicalCallsRequest<{ route_id: string; period: string }>({ acao: "enviar", os_id: String(c.id) }),
    onSuccess: (res, c) => {
      toast.success(`O.S. ${c.numero ?? ""} enviada para Rotas (${res.period === "TARDE" ? "tarde" : "manhã"} de hoje)`);
      queryClient.setQueryData<{ chamados: Chamado[]; total: number }>(KEY, (old) =>
        old ? { ...old, chamados: old.chamados.filter((x) => x.id !== c.id), total: Math.max(0, old.total - 1) } : old,
      );
      queryClient.invalidateQueries({ queryKey: KEY });
      queryClient.invalidateQueries({ queryKey: ["routes"] });
    },
    onError: (e: Error) => {
      toast.error(e.message);
      queryClient.invalidateQueries({ queryKey: KEY });
    },
  });

  const chamados = data?.chamados ?? [];

  return (
    <div className="p-4 md:p-6 pb-24 lg:pb-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
            <Wrench className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-bold">Chamados Técnicos</h1>
            <p className="text-sm text-muted-foreground">
              O.S. em "Chamado técnico" no Service Order Perfect, aguardando envio para Rotas
            </p>
          </div>
        </div>
        {isStock && (
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        )}
      </div>

      {!isStock ? (
        <Card className="p-6 text-sm text-muted-foreground">
          Os chamados técnicos estão disponíveis somente na empresa Stock 360.
        </Card>
      ) : isLoading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin mr-2" /> Buscando chamados…
        </div>
      ) : error ? (
        <Card className="p-6 space-y-3" data-testid="chamados-erro">
          <p className="text-sm text-destructive">{(error as Error).message}</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Tentar de novo
          </Button>
        </Card>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" data-testid="chamados-total">
            {chamados.length} {chamados.length === 1 ? "chamado" : "chamados"} · a rota é criada com motorista{" "}
            {CHAMADO_DEFAULTS.driverName}, veículo {CHAMADO_DEFAULTS.vehiclePlate} e pagamento{" "}
            {CHAMADO_DEFAULTS.paymentMethodName}
          </p>
          {chamados.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              Nenhum chamado técnico aguardando envio.
            </Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {chamados.map((c) => {
                const cl = c.cliente ?? {};
                const endereco = chamadoEndereco(cl);
                const local = [cl.bairro, cl.cidade, cl.cep].filter(Boolean).join(" · ");
                const fone = cl.celular || cl.telefone;
                const equip = chamadoEquipamento(c);
                const sending = enviar.isPending && enviar.variables?.id === c.id;
                return (
                  <Card key={String(c.id)} className="p-4 flex flex-col gap-3" data-testid="chamado-card">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Badge variant="outline" className="mb-1">O.S. {c.numero ?? "—"}</Badge>
                        <p className="font-semibold leading-tight break-words">{cl.nome_razao || "Cliente não informado"}</p>
                      </div>
                      {c.data_abertura && (
                        <span className="text-xs text-muted-foreground whitespace-nowrap">{manausShort(c.data_abertura)}</span>
                      )}
                    </div>
                    <div className="space-y-1.5 text-sm">
                      <p className="flex gap-2">
                        <Wrench className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                        <span className="break-words">{equip || "Equipamento não informado"}</span>
                      </p>
                      <p className="flex gap-2">
                        <MapPin className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                        <span className="break-words">
                          {endereco || "Endereço não informado"}
                          {local && <span className="block text-muted-foreground">{local}</span>}
                        </span>
                      </p>
                      {fone && (
                        <p className="flex gap-2">
                          <Phone className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                          <span>{fone}{cl.contato ? ` · ${cl.contato}` : ""}</span>
                        </p>
                      )}
                      {c.defeito_informado && (
                        <p className="text-muted-foreground break-words line-clamp-3">Defeito: {c.defeito_informado}</p>
                      )}
                    </div>
                    <Button className="mt-auto w-full" onClick={() => enviar.mutate(c)} disabled={enviar.isPending}>
                      {sending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
                      Enviar para Rotas
                    </Button>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
