-- O Caderno — liquidação rápida de palpites e bloqueio de remoção de talões
--
-- Esta migração:
--   • bloqueia a remoção (DELETE) de talões próprios depois de o evento começar
--     (ou de o palpite estar liquidado / fora do prazo de registo), mantendo a
--     remoção de talões associados a palpites que já não estão visíveis no site
--     (edição em rascunho, agendada, despublicada, na lixeira ou inexistente);
--   • cria admin_liquidar_palpite(tip_id, estado, nota) para a secção
--     «Por liquidar» do /admin: valida autor, estado, início do evento e nota
--     de estado obrigatória, guarda a versão anterior da edição, atualiza o
--     palpite (gatilhos de liquidado_em/auditoria) e o carimbo da edição;
--   • cria o marcador liquidar_palpite_ativa() para o /admin detetar a migração.
--
-- Aplicar depois de 20261231000013_inicio_evento.sql. Idempotente.

-- ---------------------------------------------------------------------------
-- 1. Talões: remoção só com o registo aberto
-- ---------------------------------------------------------------------------
create or replace function public.palpite_removivel(p_tip_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1
    from public.tips t
    join public.editions e on e.numero = t.edicao
    where t.id = p_tip_id
      and e.publicado
      and e.eliminado_em is null
      and (e.publicado_em is null or e.publicado_em <= now())
  )
  or public.palpite_publico(p_tip_id);
$$;

revoke all on function public.palpite_removivel(text) from public;
grant execute on function public.palpite_removivel(text) to authenticated;

comment on function public.palpite_removivel(text) is
  'True quando o leitor pode remover o próprio talão: o palpite ainda aceita registos (palpite_publico) ou já não está visível publicamente (edição em rascunho, agendada, despublicada, na lixeira ou palpite inexistente).';

drop policy if exists "bets: apagar os proprios" on public.bets;
create policy "bets: apagar os proprios"
  on public.bets for delete to authenticated
  using ((select auth.uid()) = user_id and public.palpite_removivel(tip_id));

-- ---------------------------------------------------------------------------
-- 2. Liquidação rápida de um palpite (só depois de o evento começar)
-- ---------------------------------------------------------------------------
create or replace function public.admin_liquidar_palpite(
  p_tip_id text,
  p_estado text,
  p_nota_estado text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_autor_atual uuid := public.autor_atual_id();
  v_eh_proprietario boolean := public.e_proprietario();
  v_estado text := lower(btrim(coalesce(p_estado, '')));
  v_tip_id text := btrim(coalesce(p_tip_id, ''));
  v_numero integer;
  v_tip public.tips%rowtype;
  v_ed public.editions%rowtype;
  v_nota text;
  v_versao_id bigint;
  v_atualizado_em timestamptz;
begin
  if v_autor_atual is null then
    raise exception 'Sessão sem autor ativo.' using errcode = '42501';
  end if;

  if v_estado not in ('ganha', 'perde', 'anulada', 'meia-ganha', 'meia-perde') then
    raise exception 'Estado inválido. Usa ganha, perde, anulada, meia-ganha ou meia-perde.' using errcode = '22023';
  end if;

  if v_tip_id = '' then
    raise exception 'Palpite inválido.' using errcode = '22023';
  end if;

  -- Bloqueia primeiro a edição (mesma ordem de admin_guardar_edicao) e só depois o palpite.
  select t.edicao into v_numero from public.tips t where t.id = v_tip_id;
  if not found then
    raise exception 'Palpite % não encontrado.', v_tip_id using errcode = 'P0002';
  end if;

  select * into v_ed from public.editions e where e.numero = v_numero for update;
  if not found then
    raise exception 'Edição n.º % não encontrada.', v_numero using errcode = 'P0002';
  end if;
  if v_ed.eliminado_em is not null then
    raise exception 'A edição n.º % está na lixeira. Restaura-a primeiro.', v_numero using errcode = '22023';
  end if;

  if not (v_eh_proprietario or v_ed.autor_id = v_autor_atual) then
    raise exception 'Sem permissão para liquidar o palpite % da edição n.º %.', v_tip_id, v_numero using errcode = '42501';
  end if;

  select * into v_tip from public.tips t where t.id = v_tip_id and t.edicao = v_numero for update;
  if not found then
    raise exception 'Palpite % não encontrado na edição n.º %.', v_tip_id, v_numero using errcode = 'P0002';
  end if;

  if v_tip.estado <> 'pendente' then
    raise exception 'O palpite % já está liquidado (%). Corrige-o em Editar / liquidar.', v_tip.id, v_tip.estado using errcode = '22023';
  end if;

  if v_tip.evento_em is not null then
    if v_tip.evento_em > now() then
      raise exception 'O evento do palpite % ainda não começou.', v_tip.id using errcode = '22023';
    end if;
  elsif v_ed.data >= (now() at time zone 'Europe/Lisbon')::date then
    raise exception 'O evento do palpite % ainda não começou.', v_tip.id using errcode = '22023';
  end if;

  v_nota := public._edicao_texto_opcional(to_jsonb(coalesce(p_nota_estado, '')), 'nota_estado');
  if v_nota = '' then
    raise exception 'Escreve a nota de estado para liquidar o palpite %.', v_tip.id using errcode = '22023';
  end if;

  v_versao_id := public._snapshot_edicao(v_numero, 'liquidar');

  update public.tips
     set estado = v_estado,
         nota_estado = v_nota
   where id = v_tip.id
     and edicao = v_numero;

  update public.editions
     set atualizado_em = now()
   where numero = v_numero
   returning atualizado_em into v_atualizado_em;

  return jsonb_build_object(
    'tip_id', v_tip.id,
    'edicao', v_numero,
    'estado', v_estado,
    'nota_estado', v_nota,
    'versao_id', v_versao_id,
    'atualizado_em', v_atualizado_em
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Marcador da migração e privilégios
-- ---------------------------------------------------------------------------
create or replace function public.liquidar_palpite_ativa()
returns boolean
language sql
stable
as $$
  select true;
$$;

revoke all on function public.liquidar_palpite_ativa() from public;
revoke all on function public.admin_liquidar_palpite(text, text, text) from public;
grant execute on function public.liquidar_palpite_ativa() to authenticated;
grant execute on function public.admin_liquidar_palpite(text, text, text) to authenticated;

comment on function public.admin_liquidar_palpite(text, text, text) is
  'Liquida um palpite pendente depois de o evento começar: valida autor, estado, início do evento e nota de estado obrigatória, guarda versão, atualiza o palpite e o carimbo da edição.';

notify pgrst, 'reload schema';
