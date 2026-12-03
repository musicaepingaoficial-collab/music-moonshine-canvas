begin;

-- The source catalog spells the genre as FORRÓ while production already used
-- Forró. Preserve the original rows/ids and copy the reconciled links to them.
update public.discografias as original
set links = imported.links
from public.discografias as imported
where original.artista_nome = imported.artista_nome
  and original.genero = 'Forró'
  and imported.genero = 'FORRÓ';

-- These uppercase rows were introduced by the immediately preceding catalog
-- reconciliation and are redundant after their links have been copied.
delete from public.discografias
where genero = 'FORRÓ';

commit;
