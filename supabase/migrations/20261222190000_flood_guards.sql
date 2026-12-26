-- Обходная запись отметок мимо серверной проверки закрывается.
-- Фото профиля больше 2 МБ база не принимает.
-- Применять только после явного «да».

REVOKE INSERT ON public.participant_marks FROM authenticated;
DROP POLICY IF EXISTS marks_own_insert ON public.participant_marks;

UPDATE storage.buckets
SET file_size_limit = 2097152,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id = 'participant-avatars';
