-- «Сообщения» по новому макету: к каждому диалогу добавляются
--   surname_form  — форма фамилии собеседника (m/f), чтобы писать «Мария Суанова», а не «Мария Суановы»;
--   family_slug   — адрес страницы его рода, для ссылки «род Суановых»;
--   has_line      — есть ли у собеседника «Моя линия» (только да/нет, сама линия не отдаётся),
--                   и только в принятом диалоге: нужно, чтобы показывать «общий предок» лишь когда линии есть у обоих;
--   last_from_me  — последнее сообщение моё («Вы: …» в списке);
--   last_at       — время последнего сообщения.
-- Остальное без изменений; функция по-прежнему отдаёт только диалоги самого пользователя.
CREATE OR REPLACE FUNCTION public.messaging_inbox()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Войдите в аккаунт'; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', c.id, 'initiator_id', c.initiator_id, 'recipient_id', c.recipient_id, 'status', c.status,
      'updated_at', c.updated_at, 'declined_at', c.declined_at,
      'peer_id', p.id, 'name', p.display_name, 'family', p.family_name, 'city', p.city, 'avatar_path', p.avatar_path,
      'surname_form', p.surname_form,
      'family_slug', (SELECT f.slug FROM public.families f WHERE f.id = p.family_id),
      'has_line', c.status = 'accepted' AND EXISTS (SELECT 1 FROM public.user_lineage_people l WHERE l.owner_id = p.id),
      'blocked', EXISTS (SELECT 1 FROM public.user_blocks b WHERE (b.blocker_id = auth.uid() AND b.blocked_id = p.id) OR (b.blocker_id = p.id AND b.blocked_id = auth.uid())),
      'banned', EXISTS (SELECT 1 FROM public.site_bans b WHERE b.user_id IN (auth.uid(), p.id)),
      'last_body', last.body,
      'last_from_me', last.sender_id = auth.uid(),
      'last_at', last.created_at,
      'unread', (SELECT count(*) FROM public.messages m WHERE m.conversation_id = c.id AND m.sender_id <> auth.uid()
                 AND m.created_at > coalesce((SELECT r.read_at FROM public.conversation_reads r WHERE r.conversation_id = c.id AND r.user_id = auth.uid()), 'epoch'::timestamptz))
    ) ORDER BY c.updated_at DESC)
    FROM public.conversations c
    JOIN public.profiles p ON p.id = CASE WHEN c.initiator_id = auth.uid() THEN c.recipient_id ELSE c.initiator_id END
    LEFT JOIN LATERAL (SELECT m.body, m.sender_id, m.created_at FROM public.messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) last ON true
    WHERE auth.uid() IN (c.initiator_id, c.recipient_id)
  ), '[]'::jsonb);
END;
$function$;
