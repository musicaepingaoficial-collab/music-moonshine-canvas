BEGIN;

-- O teste grátis foi encerrado. Mantemos os registros para auditoria, mas
-- impedimos novas seleções e retiramos o acesso de assinaturas trial ativas.
UPDATE public.planos
SET active = false
WHERE slug = 'trial'
  AND active = true;

UPDATE public.assinaturas
SET
  status = 'inactive',
  expires_at = COALESCE(expires_at, now())
WHERE plan = 'trial'
  AND status = 'active';

COMMIT;
