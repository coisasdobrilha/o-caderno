-- O Caderno - talões só em palpites abertos e de edições de hoje ou futuras
--
-- A migração 7 já impedia talões em edições ainda não visíveis (rascunhos,
-- agendadas ou na lixeira). Faltavam duas regras que o site público já aplica:
--   * um palpite liquidado não aceita novos talões;
--   * um palpite de uma edição cuja data já passou (hora de Lisboa) não aceita
--     novos talões, mesmo que ainda esteja pendente à espera de liquidação.
--
-- Aplicar depois de 20261230000007_gravacao_atomica.sql. Idempotente.

create or replace function public.palpite_publico(p_tip_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tips t
    join public.editions e on e.numero = t.edicao
    where t.id = p_tip_id
      and t.estado = 'pendente'
      and e.publicado
      and e.eliminado_em is null
      and (e.publicado_em is null or e.publicado_em <= now())
      and e.data >= (now() at time zone 'Europe/Lisbon')::date
  );
$$;

revoke all on function public.palpite_publico(text) from public;
grant execute on function public.palpite_publico(text) to authenticated;

comment on function public.palpite_publico(text) is
  'True quando o palpite pertence a uma edição pública e não eliminada, está pendente e a data da edição é hoje ou futura (Europe/Lisbon). Controla a inserção de talões.';

notify pgrst, 'reload schema';
