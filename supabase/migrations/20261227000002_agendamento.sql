-- O Caderno — agendamento de publicação
--
-- A partir desta migração, uma edição publicada só fica visível ao público quando
-- publicado_em <= now() (hora do servidor). Uma edição com publicado = true e
-- publicado_em no futuro está AGENDADA: o autor vê-a no /admin, o site público não.
-- Os rascunhos continuam com publicado = false e publicado_em = null.
--
-- Aplicar depois de 20261226000001_esquema_inicial.sql.
-- Num projeto que já tem a migração inicial, correr só este ficheiro no SQL Editor.
-- É idempotente: pode ser corrido mais de uma vez sem efeitos duplicados.

-- Edições: rascunhos e agendadas só são visíveis ao autor; o público só vê as já devidas.
drop policy if exists "editions: ler publicadas ou admin" on public.editions;
create policy "editions: ler publicadas ou admin"
  on public.editions for select to anon, authenticated
  using (
    public.sou_admin()
    or (publicado and (publicado_em is null or publicado_em <= now()))
  );

-- Palpites: mesma regra, através da edição a que pertencem.
drop policy if exists "tips: ler de edicoes publicadas ou admin" on public.tips;
create policy "tips: ler de edicoes publicadas ou admin"
  on public.tips for select to anon, authenticated
  using (
    public.sou_admin()
    or exists (
      select 1
      from public.editions e
      where e.numero = tips.edicao
        and e.publicado
        and (e.publicado_em is null or e.publicado_em <= now())
    )
  );

comment on column public.editions.publicado_em is
  'Momento a partir do qual a edição fica visível ao público (now() do servidor). No futuro = agendada; null com publicado = true = já no ar; rascunho = publicado false.';

-- Sinal de que esta migração foi aplicada. O /admin consulta esta função antes de
-- agendar, para nunca publicar uma edição antes da hora por falta da migração.
create or replace function public.agendamento_ativo()
returns boolean
language sql
stable
as $$
  select true;
$$;

revoke all on function public.agendamento_ativo() from public;
grant execute on function public.agendamento_ativo() to authenticated;

-- Faz o PostgREST apanhar já a função nova (o /admin chama-a por RPC).
notify pgrst, 'reload schema';
