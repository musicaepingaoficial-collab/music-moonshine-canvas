alter table public.admin_push_subscriptions
  add column if not exists device_id text;

with ranked as (
  select id,
    row_number() over (
      partition by user_id, coalesce(user_agent, '')
      order by last_used_at desc, created_at desc, id desc
    ) as position
  from public.admin_push_subscriptions
)
delete from public.admin_push_subscriptions subscriptions
using ranked
where subscriptions.id = ranked.id
  and ranked.position > 1;

update public.admin_push_subscriptions
set device_id = 'legacy-' || md5(user_id::text || coalesce(user_agent, ''))
where device_id is null;

alter table public.admin_push_subscriptions
  add constraint admin_push_subscriptions_user_device_key
  unique (user_id, device_id);

