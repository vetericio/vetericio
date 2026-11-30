begin;
create function public.oricse_crm_campanha_arquivos_validos(lista jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare a jsonb; b64 text; n integer; quantidade integer:=0; inline_q integer:=0; bytes bigint:=0; inline_bytes bigint:=0; tipo text;
begin
 if jsonb_typeof(lista) is distinct from 'array' or jsonb_array_length(lista)>8 then return false; end if;
 for a in select jsonb_array_elements(lista) loop
  if jsonb_typeof(a) is distinct from 'object' or (a-array['nome','tipo','base64','inline'])<>'{}'::jsonb or
     jsonb_typeof(a->'nome') is distinct from 'string' or char_length(a->>'nome') not between 1 and 180 or
     jsonb_typeof(a->'tipo') is distinct from 'string' or jsonb_typeof(a->'base64') is distinct from 'string' then return false; end if;
  b64:=a->>'base64';tipo:=a->>'tipo';
  if length(b64)<4 or length(b64)>33333336 or length(b64)%4<>0 then return false; end if;
  n:=length(b64)/4*3-case when right(b64,2)='==' then 2 when right(b64,1)='=' then 1 else 0 end;
  if a ? 'inline' then
   if a->'inline' is distinct from 'true'::jsonb or tipo not in ('image/png','image/jpeg','image/gif') or n>262144 then return false; end if;
   inline_q:=inline_q+1; inline_bytes:=inline_bytes+n;
  else
   if tipo not in ('application/pdf','image/png','image/jpeg') then return false; end if;
   quantidade:=quantidade+1;
  end if;
  bytes:=bytes+n;
  if quantidade>5 or inline_q>3 or bytes>25000000 or inline_bytes>524288 then return false; end if;
 end loop;
 return true;
end;
$$;
revoke all on function public.oricse_crm_campanha_arquivos_validos(jsonb) from public,anon;
grant execute on function public.oricse_crm_campanha_arquivos_validos(jsonb) to authenticated;
alter table public.oricse_crm_campanhas_rascunhos drop constraint oricse_crm_campanhas_rascunhos_anexos_check;
alter table public.oricse_crm_campanhas_rascunhos add constraint oricse_crm_campanhas_rascunhos_limite_google
 check (public.oricse_crm_campanha_arquivos_validos(anexos)) not valid;
commit;
