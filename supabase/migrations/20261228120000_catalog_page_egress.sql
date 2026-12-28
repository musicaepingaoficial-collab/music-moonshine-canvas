create function public.catalog_track_page(
  p_search text default '',
  p_repertoire uuid default null,
  p_folder text default null,
  p_offset integer default 0,
  p_limit integer default 24
)
returns table (id uuid, title text, artist text, cover_url text, file_url text, drive_id uuid, subfolder text)
language sql stable security invoker set search_path = ''
as $$
  select m.id, m.title, m.artist, m.cover_url, m.file_url, m.drive_id, m.subfolder
  from public.musicas m
  where (
    p_repertoire is null or (
      nullif(m.subfolder, '') is not distinct from p_folder
      and exists (select 1 from public.repertorio_musicas rm where rm.repertorio_id = p_repertoire and rm.musica_id = m.id)
    )
  )
  and (coalesce(p_search, '') = '' or strpos(lower(m.title), lower(p_search)) > 0 or strpos(lower(m.artist), lower(p_search)) > 0)
  order by coalesce(m.subfolder, '') collate "und-x-icu",
    coalesce(
      substring(m.title from '^\s*([0-9]{1,4})(?:[ ._–—-]|$)'),
      substring(m.artist from '^\s*([0-9]{1,4})(?:[ ._–—-]|$)')
    )::integer nulls last,
    m.title collate "und-x-icu", m.id
  offset greatest(coalesce(p_offset, 0), 0)
  limit least(greatest(coalesce(p_limit, 24), 1), 100);
$$;

create function public.catalog_repertoire_folders(p_repertoire uuid)
returns table (name text, track_count bigint, total_bytes bigint)
language sql stable security invoker set search_path = ''
as $$
  select nullif(m.subfolder, ''), count(*), coalesce(sum(m.file_size), 0)::bigint
  from public.repertorio_musicas rm
  join public.musicas m on m.id = rm.musica_id
  where rm.repertorio_id = p_repertoire
  group by nullif(m.subfolder, '');
$$;

create function public.catalog_track_count(p_search text default '')
returns bigint
language sql stable security invoker set search_path = ''
as $$
  select count(*) from public.musicas m
  where coalesce(p_search, '') = '' or strpos(lower(m.title), lower(p_search)) > 0 or strpos(lower(m.artist), lower(p_search)) > 0;
$$;

create function public.catalog_repertoire_totals()
returns table (repertoire_id uuid, track_count bigint, total_bytes bigint)
language sql stable security invoker set search_path = ''
as $$
  select rm.repertorio_id, count(*), coalesce(sum(m.file_size), 0)::bigint
  from public.repertorios r
  join public.repertorio_musicas rm on rm.repertorio_id = r.id
  join public.musicas m on m.id = rm.musica_id
  group by rm.repertorio_id;
$$;

revoke execute on function public.catalog_track_page(text, uuid, text, integer, integer) from public;
revoke execute on function public.catalog_repertoire_folders(uuid) from public;
revoke execute on function public.catalog_track_count(text) from public;
revoke execute on function public.catalog_repertoire_totals() from public;
grant execute on function public.catalog_track_page(text, uuid, text, integer, integer) to authenticated;
grant execute on function public.catalog_repertoire_folders(uuid) to authenticated;
grant execute on function public.catalog_track_count(text) to authenticated;
grant execute on function public.catalog_repertoire_totals() to authenticated;
