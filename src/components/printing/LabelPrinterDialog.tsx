import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { getActiveCompanyId, getActiveCompanySlug } from '@/lib/company';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Loader2, Printer } from 'lucide-react';
import { PRINT_LIMIT_BYTES, validPrintPages } from '../../../supabase/functions/_shared/labelPrint';
export async function printApi(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('label-print', { body });
  if(error) {
    let message='Não foi possível acessar a impressão';
    try { message=(await error.context.json()).error || message; } catch { /* transport */ }
    throw new Error(message);
  }
  if(data?.error) throw new Error(data.error);
  return data;
}
async function captureLabels(view: ReactNode): Promise<string[]> {
  const container=document.createElement('div');
  container.style.cssText='position:fixed;left:-10000px;top:0;width:100mm;color:#111;background:white;';
  document.body.appendChild(container);
  const root=createRoot(container);
  try {
    flushSync(()=>root.render(<>{view}</>));
    await document.fonts.ready;
    const {default:html2canvas}=await import('html2canvas');
    const pages:string[]=[];let bytes=0;
    for(const element of Array.from(container.children)) {
      const canvas=await html2canvas(element as HTMLElement,{scale:2,backgroundColor:'#ffffff',logging:false});
      const page=canvas.toDataURL('image/png');bytes+=page.length;
      if(bytes>PRINT_LIMIT_BYTES) throw new Error('Envie menos etiquetas por vez (máximo 16 MB).');
      pages.push(page);
      canvas.width=0;canvas.height=0;
    }
    if(!validPrintPages(pages)) throw new Error('Confira o formato 100×50 e a quantidade (até 999 etiquetas).');
    return pages;
  } finally { root.unmount();container.remove(); }
}
const labels:Record<string,string>={queued:'Aguardando computador',printing:'Retirada pelo computador — aguardando confirmação',submitted:'Enviada à impressora',failed:'Falha — não reenviada',uncertain:'Confira a impressora antes de repetir',cancelled:'Cancelada'};
function LabelPrinterDialog({title,view,done}:{title:string;view?:ReactNode;done:(browser:boolean)=>void}) {
  const companyId=getActiveCompanyId();
  const requestId=useRef(crypto.randomUUID());
  const captured=useRef<string[]|null>(null);
  const [token,setToken]=useState('');
  const [sent,setSent]=useState(false);
  const status=useQuery({queryKey:['label-print',companyId],queryFn:()=>printApi({action:'status',companyId}),refetchInterval:5000});
  const refresh=()=>status.refetch();
  const send=useMutation({mutationFn:async()=>{
    if(!captured.current) captured.current=await captureLabels(view);
    return printApi({action:'enqueue',companyId,requestId:requestId.current,title:title.slice(0,160),pages:captured.current});
  },onSuccess:()=>{setSent(true);refresh();toast.success('Etiquetas na fila. Aguarde a confirmação do computador.');},onError:(e:Error)=>toast.error(e.message)});
  const configure=useMutation({mutationFn:async(action:'pair'|'revoke')=>printApi({action,companyId}),onSuccess:(d)=>{setToken(d.token||'');refresh();},onError:(e:Error)=>toast.error(e.message)});
  const cancel=useMutation({mutationFn:(jobId:string)=>printApi({action:'cancel',companyId,jobId}),onSuccess:refresh,onError:(e:Error)=>toast.error(e.message)});
  const agent=status.data?.agent;
  const online=agent?.last_seen_at && Date.now()-Date.parse(agent.last_seen_at)<60000;
  return <Dialog open onOpenChange={o=>{if(!o&&!send.isPending)done(false);}}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"><DialogHeader>
    <DialogTitle>{view?'Imprimir etiquetas':'Configurar ISD 15'}</DialogTitle>
    <DialogDescription>ISD 15 · 10.0.0.128:9100 · computador da loja (Windows 11).</DialogDescription>
  </DialogHeader>
  {status.isLoading?<p className="text-sm text-muted-foreground">Consultando computador…</p>:status.isError?<div className="space-y-2"><p className="text-sm text-destructive">Não foi possível consultar a fila.</p><Button variant="outline" onClick={()=>refresh()}>Tentar novamente</Button></div>:<>
    <p className="text-sm text-muted-foreground">{!agent?'Computador ainda não vinculado. Peça ao administrador para configurar.':online?'Computador conectado.':'Computador sem conexão recente. As etiquetas aguardam na fila até ele conectar.'}</p>
    {view && <Button className="w-full gap-2" disabled={!agent||send.isPending||sent} onClick={()=>send.mutate()}>{send.isPending?<Loader2 className="h-4 w-4 animate-spin"/>:<Printer className="h-4 w-4"/>}{sent?'Etiquetas enviadas para a fila':'Enviar à ISD 15'}</Button>}
    {send.isError&&<p className="text-xs text-muted-foreground">Tentar novamente nesta janela não cria outra cópia. Confira a fila antes de fechar e repetir.</p>}
    {status.data?.isAdmin&&<div className="hidden space-y-3 rounded-md border p-3 md:block">
      <h3 className="text-sm font-semibold">Configuração do computador</h3>
      <p className="text-xs text-muted-foreground">No Windows 11 onde a impressora funciona, use o pacote de instalação recebido nesta conversa. Não abra portas da rede.</p>
      <Label htmlFor="print-endpoint">Endereço para colar no instalador</Label>
      <Input id="print-endpoint" readOnly value={`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/label-print`}/>
      {!agent&&<Button variant="secondary" disabled={configure.isPending} onClick={()=>configure.mutate('pair')}>Gerar credencial do computador</Button>}
      {agent&&<Button variant="outline" disabled={configure.isPending} onClick={()=>{if(window.confirm('Desativar o computador? Ele deixará de receber novas etiquetas.'))configure.mutate('revoke');}}>Desativar computador</Button>}
      {token&&<div className="space-y-2"><Label htmlFor="print-token">Credencial — copie agora para o instalador</Label><Input id="print-token" type="password" readOnly value={token}/><Button variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(token);toast.success('Credencial copiada');}catch{toast.error('Selecione a credencial e copie manualmente');}}}>Copiar credencial</Button><p className="text-xs text-muted-foreground">Não compartilhe. Ela só aparece nesta janela.</p></div>}
    </div>}
    {!!status.data?.jobs?.length&&<div className="space-y-2"><h3 className="text-sm font-semibold">Últimos envios</h3>{status.data.jobs.map((j:any)=><div key={j.id} className="rounded-md border p-2 text-xs"><p className="font-medium">{j.title}</p><p>{labels[j.status]||j.status}</p>{j.status==='printing'&&Date.now()-Date.parse(j.claimed_at)>120000&&<p className="text-muted-foreground">Sem confirmação recente. Confira a impressora; não há reenvio automático.</p>}{j.message&&<p className="text-muted-foreground">{j.message}</p>}{j.status==='queued'&&<Button size="sm" variant="ghost" disabled={cancel.isPending} onClick={()=>cancel.mutate(j.id)}>Cancelar envio</Button>}</div>)}</div>}
  </>}
  {view&&!sent&&<Button variant="outline" className="hidden md:inline-flex" disabled={send.isPending} onClick={()=>done(true)}>Usar impressão do navegador</Button>}
  <p className="text-xs text-muted-foreground">“Enviada à impressora” confirma o envio pelo Windows, não a saída física da etiqueta.</p>
  <Button variant="ghost" disabled={send.isPending} onClick={()=>done(false)}>Fechar</Button>
  </DialogContent></Dialog>;
}
/** Returns true only when the user explicitly chooses the existing browser path. */
export function chooseLabelPrinter(title:string,view:ReactNode):Promise<boolean> {
  if(getActiveCompanySlug()!=='stock360') return Promise.resolve(true);
  return openDialog(title,view);
}
export function configureLabelPrinter() { return openDialog('Configurar ISD 15'); }
function openDialog(title:string,view?:ReactNode):Promise<boolean> {
  const host=document.createElement('div');document.body.appendChild(host);
  const root=createRoot(host);const client=new QueryClient();
  return new Promise(resolve=>{
    const done=(browser:boolean)=>{resolve(browser);queueMicrotask(()=>{root.unmount();client.clear();host.remove();});};
    root.render(<QueryClientProvider client={client}><LabelPrinterDialog title={title} view={view} done={done}/></QueryClientProvider>);
  });
}
