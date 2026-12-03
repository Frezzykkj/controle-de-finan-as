import os
from pathlib import Path


_DEFAULT_TEST_DB_PATH = Path(__file__).resolve().parents[1] / "storage" / "test_database.db"
# Optional override so two suites (e.g. the PostgreSQL numeric simulation) can
# run side by side without sharing the same SQLite file.
TEST_DB_PATH = Path(os.environ.get("NIVRA_TEST_DB_PATH") or _DEFAULT_TEST_DB_PATH)

# Opt-in real PostgreSQL (used by CI with a throwaway service container).
# The schema is dropped between tests, so only a local, explicitly named
# database is ever accepted.
_POSTGRES_URL = os.environ.get("NIVRA_TEST_POSTGRES_URL", "").strip()
_SAFE_POSTGRES_HOSTS = {"localhost", "127.0.0.1", "::1"}


def _validated_postgres_url(raw: str) -> str:
    from sqlalchemy.engine import make_url

    url = make_url(raw)
    if url.get_backend_name() != "postgresql":
        raise RuntimeError("NIVRA_TEST_POSTGRES_URL precisa ser PostgreSQL.")
    if (url.host or "").casefold() not in _SAFE_POSTGRES_HOSTS:
        raise RuntimeError("NIVRA_TEST_POSTGRES_URL só aceita host local.")
    if not (url.database or "").casefold().startswith("nivra_ci"):
        raise RuntimeError("NIVRA_TEST_POSTGRES_URL exige um banco nivra_ci*.")
    for variable in ("DATABASE_URL", "DATABASE_URL_UNPOOLED"):
        if os.environ.get(variable, "").strip():
            raise RuntimeError(f"Remova {variable} ao testar com PostgreSQL local.")
    return raw


os.environ["APP_ENV"] = "test"
if _POSTGRES_URL:
    os.environ["TEST_DATABASE_URL"] = _validated_postgres_url(_POSTGRES_URL)
else:
    os.environ["TEST_DATABASE_URL"] = f"sqlite+pysqlite:///{TEST_DB_PATH.as_posix()}"


def scratch_db_path(name: str) -> Path:
    """Private SQLite file for migration tests.

    Keeps the historical file name by default; when NIVRA_TEST_DB_PATH is set
    (parallel runs, or a faster disk), lives next to that file with the run's
    name as prefix so files never collide.
    """
    if os.environ.get("NIVRA_TEST_DB_PATH"):
        return TEST_DB_PATH.parent / f"{TEST_DB_PATH.stem}__{name}"
    return _DEFAULT_TEST_DB_PATH.parent / name


def using_postgres() -> bool:
    return bool(_POSTGRES_URL)


def wipe_test_database() -> None:
    """Leave the test database completely empty (no tables, no revision)."""
    from database.connection import dispose_engine

    dispose_engine()
    if not _POSTGRES_URL:
        TEST_DB_PATH.unlink(missing_ok=True)
        return
    from sqlalchemy import create_engine, text
    from sqlalchemy.pool import NullPool

    from database.connection import get_database_url

    engine = create_engine(get_database_url(), poolclass=NullPool)
    try:
        with engine.begin() as connection:
            connection.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
            connection.execute(text("CREATE SCHEMA public"))
    finally:
        engine.dispose()


def reset_test_database() -> None:
    from database.migrations import upgrade_database

    wipe_test_database()
    upgrade_database()


def remove_test_database() -> None:
    wipe_test_database()
