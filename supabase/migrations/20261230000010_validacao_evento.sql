-- O Caderno — validação e normalização do campo evento dos palpites
--
-- Regras (iguais às do editor em validacao.js):
--   • sem quebras de linha, tabs ou caracteres de controlo;
--   • texto normalizado (espaços colapsados), 3 a 120 caracteres;
--   • nas modalidades de confronto direto, formato "Equipa A – Equipa B":
--     aceita "-", "–", "—", "vs" e "v" como separadores e normaliza para " – ";
--     cada lado tem 2 a 60 caracteres e os lados não podem ser iguais;
--   • nas modalidades de evento/etapa (Fórmula 1, Ciclismo) e em Outro,
--     aceita texto descritivo com 3 a 120 caracteres.
--
-- A validação corre num gatilho BEFORE INSERT OR UPDATE em public.tips, pelo que
-- protege a gravação atómica, a importação de conteúdo, versões e pedidos REST.
-- Atualizações que não mexem em evento nem modalidade mantêm os dados antigos
-- intactos (compatibilidade com conteúdo histórico).
--
-- Aplicar depois de 20261230000009_modalidade_palpites.sql. Idempotente.

create or replace function public._validar_evento_palpite(p_modalidade text, p_evento text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v text;
  v_partes text[];
  v_a text;
  v_b text;
  v_confronto boolean;
begin
  if p_evento is null then
    raise exception 'Dados inválidos: o evento do palpite é obrigatório.' using errcode = '22023';
  end if;
  if p_evento ~ '[\n\r\t]' or p_evento ~ '[[:cntrl:]]' then
    raise exception 'Dados inválidos: o evento do palpite tem de estar numa só linha.' using errcode = '22023';
  end if;

  v := regexp_replace(btrim(p_evento), '[[:space:]]+', ' ', 'g');
  if length(v) < 3 then
    raise exception 'Dados inválidos: o evento do palpite é obrigatório.' using errcode = '22023';
  end if;
  if length(v) > 120 then
    raise exception 'Dados inválidos: o evento do palpite não pode ter mais de 120 caracteres.' using errcode = '22023';
  end if;

  v_confronto := lower(btrim(coalesce(p_modalidade, ''))) in (
    'futebol', 'nba', 'hóquei no gelo', 'ténis', 'futebol americano',
    'basebol', 'andebol', 'voleibol', 'rugbi', 'mma', 'boxe'
  );

  if v_confronto then
    v := regexp_replace(v, '[[:space:]]+-[[:space:]]+', ' – ', 'g');
    v := regexp_replace(v, '[[:space:]]*[–—][[:space:]]*', ' – ', 'g');
    v := regexp_replace(v, '[[:space:]]+(vs\.?|v\.?)[[:space:]]+', ' – ', 'gi');
    v := regexp_replace(btrim(v), '[[:space:]]+', ' ', 'g');
    v_partes := string_to_array(v, ' – ');
    if array_length(v_partes, 1) is distinct from 2 then
      raise exception 'Dados inválidos: o evento do palpite tem de ter o formato "Equipa A – Equipa B".' using errcode = '22023';
    end if;
    v_a := btrim(v_partes[1]);
    v_b := btrim(v_partes[2]);
    if length(v_a) < 2 or length(v_b) < 2 then
      raise exception 'Dados inválidos: cada lado do evento tem de ter pelo menos 2 caracteres.' using errcode = '22023';
    end if;
    if length(v_a) > 60 or length(v_b) > 60 then
      raise exception 'Dados inválidos: cada lado do evento não pode ter mais de 60 caracteres.' using errcode = '22023';
    end if;
    if lower(v_a) = lower(v_b) then
      raise exception 'Dados inválidos: os dois lados do evento não podem ser iguais.' using errcode = '22023';
    end if;
    return v_a || ' – ' || v_b;
  end if;

  return v;
end;
$$;

create or replace function public.tips_validar_evento()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and new.evento is not distinct from old.evento
     and new.modalidade is not distinct from old.modalidade then
    return new;
  end if;
  new.evento := public._validar_evento_palpite(new.modalidade, new.evento);
  return new;
end;
$$;

drop trigger if exists tips_validar_evento on public.tips;
create trigger tips_validar_evento
  before insert or update of modalidade, evento on public.tips
  for each row execute function public.tips_validar_evento();

revoke all on function public._validar_evento_palpite(text, text) from public, anon, authenticated;
revoke all on function public.tips_validar_evento() from public, anon, authenticated;

comment on function public._validar_evento_palpite(text, text) is
  'Valida e normaliza o evento de um palpite conforme a modalidade.';
