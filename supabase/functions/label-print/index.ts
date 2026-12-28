import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { PRINT_LIMIT_BYTES, validPrintPages, canFinishPrint } from '../_shared/labelPrint.ts';
const json = (body: unknown, status=200) => new Response(JSON.stringify(body), {status, headers:{...corsHeaders,'Content-Type':'application/json','Cache-Control':'no-store'}});
const uuid = z.string().uuid();
const schema = z.discriminatedUnion('action', [
  z.object({action:z.literal('status'),companyId:uuid}),
  z.object({action:z.literal('pair'),companyId:uuid}),
  z.object({action:z.literal('revoke'),companyId:uuid}),
  z.object({action:z.literal('enqueue'),companyId:uuid,requestId:uuid,title:z.string().trim().min(1).max(160),pages:z.unknown().refine(validPrintPages,'Etiquetas inválidas ou acima de 16 MB')}),
  z.object({action:z.literal('cancel'),companyId:uuid,jobId:uuid}),
  z.object({action:z.literal('poll')}),
  z.object({action:z.literal('finish'),jobId:uuid,status:z.enum(['submitted','failed','uncertain']),message:z.string().max(300).optional()}),
]);
async function hash(token: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))).map(x=>x.toString(16).padStart(2,'0')).join('');
}
Deno.serve(async req => {
  if(req.method==='OPTIONS') return new Response('ok',{headers:corsHeaders});
  if(req.method!=='POST') return json({error:'Método não permitido'},405);
  try {
    // Bound the body while streaming, including clients that omit Content-Length.
    const reader=req.body?.getReader(); if(!reader) return json({error:'Dados inválidos'},400);
    const chunks:Uint8Array[]=[]; let size=0;
    while(true) { const {done,value}=await reader.read(); if(done) break; size+=value.length; if(size>PRINT_LIMIT_BYTES+65536){await reader.cancel();return json({error:'Envie menos etiquetas por vez (máximo 16 MB)'},413);} chunks.push(value); }
    const bytes=new Uint8Array(size); let offset=0; for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
    let body; try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{return json({error:'Dados inválidos'},400);}
    const parsed=schema.safeParse(body); if(!parsed.success) return json({error:'Dados inválidos: confira a quantidade e o formato das etiquetas'},400);
    const b=parsed.data;
    const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const must = (r:any) => {if(r.error) throw new Error('Não foi possível acessar a fila'); return r.data;};
    if(b.action==='poll'||b.action==='finish') {
      const token=req.headers.get('x-print-token')||'';
      if(!/^[a-f0-9]{64}$/.test(token)) return json({error:'Computador não autorizado'},401);
      const agent=must(await db.from('label_print_agents').select('id,company_id').eq('token_hash',await hash(token)).is('revoked_at',null).maybeSingle());
      if(!agent) return json({error:'Computador não autorizado'},401);
      must(await db.from('label_print_agents').update({last_seen_at:new Date().toISOString()}).eq('id',agent.id).is('revoked_at',null));
      if(b.action==='poll') {const jobs=must(await db.rpc('claim_label_print_job',{p_agent_id:agent.id}));return json({job:jobs?.[0]||null});}
      const job=must(await db.from('label_print_jobs').select('status,agent_id').eq('id',b.jobId).eq('company_id',agent.company_id).maybeSingle());
      if(!job) return json({error:'Etiqueta não encontrada'},404);
      if(job.status===b.status && job.agent_id===agent.id) return json({ok:true});
      if(!canFinishPrint(job.status,job.agent_id,agent.id)) return json({error:'Etiqueta já finalizada ou pertence a outro computador'},409);
      must(await db.from('label_print_jobs').update({status:b.status,message:b.message||null,finished_at:new Date().toISOString(),pages:[]}).eq('id',b.jobId).eq('agent_id',agent.id).eq('status','printing'));
      return json({ok:true});
    }
    const authorization=req.headers.get('Authorization')||'';
    const caller=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:authorization}}});
    const {data:{user},error}=await caller.auth.getUser();
    if(error||!user) return json({error:'Entre no aplicativo para imprimir'},401);
    const access=must(await db.rpc('has_company_access',{_user_id:user.id,_company_id:b.companyId}));
    const stock=must(await db.from('companies').select('slug').eq('id',b.companyId).maybeSingle());
    if(!access||stock?.slug!=='stock360') return json({error:'Impressora disponível apenas para a Stock 360'},403);
    const admin=must(await db.rpc('has_role',{_user_id:user.id,_role:'admin'}));
    if(b.action==='pair'||b.action==='revoke') {
      if(!admin) return json({error:'Somente o administrador configura a impressora'},403);
      if(b.action==='revoke') {must(await db.from('label_print_agents').update({revoked_at:new Date().toISOString()}).eq('company_id',b.companyId).is('revoked_at',null));return json({ok:true});}
      const token=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,'0')).join('');
      // Existing credentials must be revoked explicitly, never silently replaced.
      const r=await db.from('label_print_agents').insert({company_id:b.companyId,token_hash:await hash(token)});
      if(r.error?.code==='23505') return json({error:'Já existe um computador vinculado. Desative-o antes de gerar outra credencial.'},409);
      must(r); return json({token});
    }
    if(b.action==='status') {
      const agent=must(await db.from('label_print_agents').select('id,name,last_seen_at').eq('company_id',b.companyId).is('revoked_at',null).maybeSingle());
      const jobs=must(await db.from('label_print_jobs').select('id,title,status,created_at,claimed_at,message,created_by').eq('company_id',b.companyId).order('created_at',{ascending:false}).limit(10));
      return json({agent,jobs,isAdmin:admin});
    }
    if(b.action==='cancel') {
      const q=db.from('label_print_jobs').update({status:'cancelled',pages:[],finished_at:new Date().toISOString()}).eq('id',b.jobId).eq('company_id',b.companyId).eq('status','queued');
      if(!admin) q.eq('created_by',user.id);
      const rows=must(await q.select('id')); if(!rows?.length) return json({error:'Não é possível cancelar: a etiqueta já saiu da fila ou pertence a outro usuário'},409);
      return json({ok:true});
    }
    if(b.action==='enqueue') {
      const agent=must(await db.from('label_print_agents').select('id').eq('company_id',b.companyId).is('revoked_at',null).maybeSingle());
      if(!agent) return json({error:'O administrador precisa vincular o computador da impressora'},409);
      const previous=must(await db.from('label_print_jobs').select('id,status').eq('company_id',b.companyId).eq('request_id',b.requestId).maybeSingle());
      if(previous) return json({job:previous});
      const r=await db.from('label_print_jobs').insert({company_id:b.companyId,request_id:b.requestId,created_by:user.id,title:b.title,pages:b.pages}).select('id,status').single();
      if(r.error?.code==='23505') return json({job:must(await db.from('label_print_jobs').select('id,status').eq('company_id',b.companyId).eq('request_id',b.requestId).single())});
      return json({job:must(r)});
    }
  } catch { return json({error:'Não foi possível acessar a fila de impressão. Tente novamente.'},500); }
});
