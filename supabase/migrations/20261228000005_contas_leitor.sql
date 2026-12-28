-- O Caderno — Fase 2b: contas de leitor e Livro sincronizado
-- Aplicar depois da migração 4, no SQL Editor do Supabase. Idempotente.
--
-- O que faz:
--   1. Garante que cada conta de autenticação (auth.users) tem perfil em public.profiles.
--   2. Limita a edição do perfil aos campos que o leitor pode mudar (nome, banca_inicial).
--   3. Restringe a criação de talões a palpites de edições publicadas e não eliminadas.
--   4. Cria public.apagar_conta() para o leitor apagar a própria conta e os seus dados.
--   5. Cria public.contas_ativas() como marcador para o site público detetar esta migração.
--
-- O login de leitor é feito pela Supabase Auth (ligação mágica por email), separado
-- das contas de autores/admin (admin_emails/autores). Não há auto-registo no /admin.

-- ---------------------------------------------------------------------------
-- 1. Perfis: trigger de criação + backfill de contas existentes sem perfil
-- ---------------------------------------------------------------------------
create or replace function public.criar_perfil_novo_utilizador()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, nome)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'nome', ''), 80))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists ao_criar_utilizador on auth.users;
create trigger ao_criar_utilizador
  after insert on auth.users
  for each row execute function public.criar_perfil_novo_utilizador();

insert into public.profiles (id, nome)
select u.id, left(coalesce(u.raw_user_meta_data ->> 'nome', ''), 80)
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

revoke all on function public.criar_perfil_novo_utilizador() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Perfil: o próprio só pode alterar nome e banca_inicial
-- ---------------------------------------------------------------------------
revoke update on public.profiles from authenticated;
grant update (nome, banca_inicial) on public.profiles to authenticated;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_nome_tamanho') then
    alter table public.profiles
      add constraint profiles_nome_tamanho check (char_length(btrim(nome)) <= 80);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_banca_limite') then
    alter table public.profiles
      add constraint profiles_banca_limite check (banca_inicial <= 100000000);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Talões: só em palpites de edições públicas e não eliminadas
-- ---------------------------------------------------------------------------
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
      and e.publicado
      and e.eliminado_em is null
  );
$$;

revoke all on function public.palpite_publico(text) from public;
grant execute on function public.palpite_publico(text) to authenticated;

drop policy if exists "bets: criar os proprios" on public.bets;
create policy "bets: criar os proprios"
  on public.bets for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and public.palpite_publico(tip_id)
  );

-- ---------------------------------------------------------------------------
-- 4. Apagar a própria conta (RGPD): perfil/talões e utilizador de autenticação
--    auth.users -> public.profiles (cascade) -> public.bets (cascade)
-- ---------------------------------------------------------------------------
create or replace function public.apagar_conta()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'É preciso ter sessão iniciada.' using errcode = '28000';
  end if;
  delete from public.profiles where id = v_uid;
  delete from auth.users where id = v_uid;
  return true;
end;
$$;

revoke all on function public.apagar_conta() from public;
grant execute on function public.apagar_conta() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Marcador da migração (deteção no site público)
-- ---------------------------------------------------------------------------
create or replace function public.contas_ativas()
returns boolean
language sql
stable
as $$
  select true;
$$;

revoke all on function public.contas_ativas() from public;
grant execute on function public.contas_ativas() to anon, authenticated;
