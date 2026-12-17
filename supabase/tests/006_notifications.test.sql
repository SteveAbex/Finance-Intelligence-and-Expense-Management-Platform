begin;
select plan(8);

insert into auth.users (id, email, raw_user_meta_data, aud, role)
values ('77777777-7777-7777-7777-777777777777', 'not-a@example.com', '{"full_name":"A","terms_version":"2026-12"}', 'authenticated', 'authenticated'),
       ('88888888-8888-8888-8888-888888888888', 'not-b@example.com', '{"full_name":"B","terms_version":"2026-12"}', 'authenticated', 'authenticated');
insert into public.notifications (user_id, type, channel, dedupe_key, status, title)
values ('77777777-7777-7777-7777-777777777777', 'weekly_summary', 'email', 'weekly_summary:2026-12-07', 'sent', 'Weekly summary');
select throws_ok($q$insert into public.notifications (user_id, type, channel, dedupe_key, status, title)
  values ('77777777-7777-7777-7777-777777777777', 'weekly_summary', 'email', 'weekly_summary:2026-12-07', 'sent', 'again')$q$,
  '23505', null, 'the same message cannot be recorded twice on a channel');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated","aal":"aal1"}', true);
select is((select count(*)::int from public.notifications), 1, 'a user sees their own delivery history');
select throws_ok($q$insert into public.notifications (user_id, type, channel, dedupe_key, status, title)
  values ('77777777-7777-7777-7777-777777777777', 'weekly_summary', 'push', 'x', 'sent', 'x')$q$, '42501', null, 'users cannot write delivery records');
select lives_ok($q$insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://push.example.com/a', 'BKey000000000', 'auth00000')$q$, 'a user can register a push device');
select throws_ok($q$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('88888888-8888-8888-8888-888888888888', 'https://push.example.com/b', 'BKey000000000', 'auth00000')$q$,
  '42501', null, 'cannot register a device for someone else');
select throws_ok($q$insert into public.push_subscriptions (endpoint, p256dh, auth) values ('http://push.example.com/c', 'BKey000000000', 'auth00000')$q$, '23514', null, 'push endpoints must be https');
select throws_ok($q$update public.profiles set created_at = now(), discreet_notifications = true where user_id = '77777777-7777-7777-7777-777777777777'$q$, '42501', null, 'profile columns stay restricted');

select set_config('request.jwt.claims', '{"sub":"88888888-8888-8888-8888-888888888888","role":"authenticated","aal":"aal1"}', true);
select is((select count(*)::int from public.notifications) + (select count(*)::int from public.push_subscriptions), 0, 'another user sees no notifications or devices');

select * from finish();
rollback;
