import logging
from typing import Optional
from core.config import get_settings

logger = logging.getLogger("supabase")
_client = None


def get_supabase_client():
    """
    Get or create a cached Supabase service-role client.
    Returns None if environment variables are not configured or on import error.
    """
    global _client
    if _client is not None:
        return _client

    settings = get_settings()
    url = getattr(settings, "SUPABASE_URL", "") or "https://rwtimhnxghgzkgrdymmq.supabase.co"
    key = (
        getattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "")
        or getattr(settings, "SUPABASE_SECRET_KEY", "")
        or getattr(settings, "SUPABASE_ANON_KEY", "")
        or getattr(settings, "SUPABASE_PUBLISHABLE_KEY", "")
    )
    if not url or not key:
        return None

    try:
        from supabase import Client, create_client
        _client = create_client(url, key)
        return _client
    except Exception as e:
        logger.warning("Could not initialize Supabase client: %s", e)
        return None


def get_user_supabase_client(access_token: Optional[str] = None):
    """
    Return a Supabase client authenticated as the user (via their JWT) when
    SUPABASE_SERVICE_ROLE_KEY is not configured, or the service-role client when it is.
    This allows local clones running with only SUPABASE_ANON_KEY to pass RLS policies.
    """
    settings = get_settings()
    has_service_key = bool(
        getattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "")
        or getattr(settings, "SUPABASE_SECRET_KEY", "")
    )
    if has_service_key or not access_token:
        return get_supabase_client()

    url = getattr(settings, "SUPABASE_URL", "") or "https://rwtimhnxghgzkgrdymmq.supabase.co"
    anon_key = (
        getattr(settings, "SUPABASE_ANON_KEY", "")
        or getattr(settings, "SUPABASE_PUBLISHABLE_KEY", "")
    )
    if not url or not anon_key:
        return get_supabase_client()

    try:
        from supabase import create_client
        from supabase.lib.client_options import ClientOptions

        options = ClientOptions(
            headers={"Authorization": f"Bearer {access_token}"}
        )
        return create_client(url, anon_key, options=options)
    except Exception as e:
        logger.warning("Could not initialize user-scoped Supabase client: %s", e)
        return get_supabase_client()


# Backwards compatibility re-export
try:
    from core.auth import get_current_user
except ImportError:
    pass

