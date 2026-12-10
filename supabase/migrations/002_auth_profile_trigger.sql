-- Create a profile for every new Supabase auth user, regardless of provider.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.user_profiles (user_id, full_name, phone, preferred_language)
  VALUES (
    NEW.id,
    LEFT(
      NULLIF(
        TRIM(COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', '')),
        ''
      ),
      100
    ),
    LEFT(COALESCE(NEW.phone, ''), 20),
    'en'
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Backfill existing auth users without changing profiles that already exist.
INSERT INTO public.user_profiles (user_id, full_name, phone, preferred_language)
SELECT
  users.id,
  LEFT(
    NULLIF(
      TRIM(COALESCE(users.raw_user_meta_data ->> 'full_name', users.raw_user_meta_data ->> 'name', '')),
      ''
    ),
    100
  ),
  LEFT(COALESCE(users.phone, ''), 20),
  'en'
FROM auth.users AS users
ON CONFLICT (user_id) DO NOTHING;
