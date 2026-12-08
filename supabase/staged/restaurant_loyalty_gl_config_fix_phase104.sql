-- Correct existing PL/pgSQL variable/column ambiguity found in full schema CI.
-- Preserve authorization, account checks, configuration and audit behavior.
CREATE OR REPLACE FUNCTION pronto_private.save_gl_config(p_business uuid, p_revenue text, p_cash text, p_bank text, p_mpesa text, p_emola text, p_enabled boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.pronto_gl_posting_config%rowtype; v_account_code text;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'gl_access_denied';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_business::text||':glconfig',0));
 foreach v_account_code in array array[p_revenue,p_cash,p_bank,p_mpesa,p_emola,'4.1.1','4.4.3.3.1'] loop
  if v_account_code is null or not exists(select 1 from public.pronto_gl_accounts a where a.business_id=p_business and a.code=v_account_code and a.active and a.postable) then raise exception 'gl_account_not_postable';end if;
 end loop;
 insert into public.pronto_gl_posting_config(business_id,revenue_code,cash_code,bank_code,mpesa_code,emola_code,enabled,updated_by)
 values(p_business,p_revenue,p_cash,p_bank,p_mpesa,p_emola,p_enabled,auth.uid())
 on conflict(business_id) do update set revenue_code=excluded.revenue_code,cash_code=excluded.cash_code,bank_code=excluded.bank_code,mpesa_code=excluded.mpesa_code,emola_code=excluded.emola_code,enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=now() returning * into cfg;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload) values(p_business,auth.uid(),'record.gl.config',jsonb_build_object('enabled',p_enabled,'revenue',p_revenue,'cash',p_cash,'bank',p_bank,'mpesa',p_mpesa,'emola',p_emola));
 return to_jsonb(cfg);
end $function$;
