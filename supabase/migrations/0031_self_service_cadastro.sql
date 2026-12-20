-- Self-service "Meu Cadastro": lets a consultor fill in their own personal
-- data (previously locked to líder-only edits by migration 0005), so the
-- líder can collect this once from everyone instead of typing it in by
-- hand per consultor — plus two new fields (address, spouse_email) the
-- líder specifically asked for (gift-sending, calling, not missing
-- birthdays — already surfaced via lib/birthdays.ts once this data exists).

alter table public.profiles add column address text;
alter table public.profiles add column spouse_email text;

-- Narrow self-edit exception, same shape as set_own_color (migration 0011):
-- only these specific personal fields, never role/manager_id/commission_pct/
-- contract_template/daily_goals etc. — those stay líder-only.
create or replace function public.set_own_profile_info(
  p_name text,
  p_phone text,
  p_birth_date date,
  p_address text,
  p_spouse_name text,
  p_spouse_phone text,
  p_spouse_birth_date date,
  p_spouse_email text
)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if p_name is null or trim(p_name) = '' then
    raise exception 'Nome não pode ficar em branco.';
  end if;
  update public.profiles
  set name = p_name,
      phone = p_phone,
      birth_date = p_birth_date,
      address = p_address,
      spouse_name = p_spouse_name,
      spouse_phone = p_spouse_phone,
      spouse_birth_date = p_spouse_birth_date,
      spouse_email = p_spouse_email
  where id = auth.uid();
end;
$$;

grant execute on function public.set_own_profile_info(text, text, date, text, text, text, date, text) to authenticated;
