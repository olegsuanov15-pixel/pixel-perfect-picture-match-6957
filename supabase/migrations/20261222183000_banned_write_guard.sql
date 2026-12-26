-- Заблокированный аккаунт не может писать в обход экрана.
-- Поддержка остаётся открытой: таблица support_messages этим правилом не закрыта.
-- Стирание при блокировке идёт от сервера, у которого auth.uid() пустой, и проходит.

CREATE OR REPLACE FUNCTION public.reject_banned_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.site_bans WHERE user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Аккаунт заблокирован на сайте';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS user_lineage_ban_guard ON public.user_lineage_people;
CREATE TRIGGER user_lineage_ban_guard
BEFORE INSERT OR UPDATE OR DELETE ON public.user_lineage_people
FOR EACH ROW EXECUTE FUNCTION public.reject_banned_write();

DROP TRIGGER IF EXISTS story_submissions_ban_guard ON public.story_submissions;
CREATE TRIGGER story_submissions_ban_guard
BEFORE INSERT OR UPDATE OR DELETE ON public.story_submissions
FOR EACH ROW EXECUTE FUNCTION public.reject_banned_write();

DROP TRIGGER IF EXISTS messages_ban_guard ON public.messages;
CREATE TRIGGER messages_ban_guard
BEFORE INSERT OR UPDATE OR DELETE ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.reject_banned_write();

DROP TRIGGER IF EXISTS profiles_ban_guard ON public.profiles;
CREATE TRIGGER profiles_ban_guard
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.reject_banned_write();

DROP TRIGGER IF EXISTS map_points_ban_update_guard ON public.map_points;
CREATE TRIGGER map_points_ban_update_guard
BEFORE UPDATE OR DELETE ON public.map_points
FOR EACH ROW EXECUTE FUNCTION public.reject_banned_write();
