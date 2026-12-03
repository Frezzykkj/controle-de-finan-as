"""Read-only release preflight for a target database.

Run it against Preview first, then (with approval) Production, BEFORE
`alembic upgrade head`. It never writes: the session is opened read-only.

It reports, without financial values or personal data:
- the credential-free fingerprint of the target (compare with /api/health);
- the current Alembic revision and the revisions still pending;
- legacy `limites` rows that would make the canonical-budget migration
  (c2d3e4f5a6b7) abort, validated with that migration's own rules.

Usage (PowerShell):
    $env:APP_ENV = "production"   # or "preview" / "development"
    $env:DATABASE_URL = "<target>"
    .venv\\Scripts\\python.exe -m scripts.release_preflight --expect-fingerprint <12 hex>

Exit code 0 = safe to migrate, 1 = blocked, 2 = configuration error.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path

from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.pool import NullPool

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from database.connection import database_target_fingerprint, get_database_url  # noqa: E402
from database.migrations import get_alembic_config  # noqa: E402

BUDGET_MIGRATION = "c2d3e4f5a6b7"


def _load_budget_migration():
    path = next((ROOT / "migrations" / "versions").glob(f"{BUDGET_MIGRATION}_*.py"))
    spec = importlib.util.spec_from_file_location("_canonical_budget_migration", path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


def _pending_revisions(current: str | None) -> list[str]:
    script = ScriptDirectory.from_config(get_alembic_config())
    head = script.get_current_head()
    if current == head:
        return []
    revisions = [rev.revision for rev in script.iterate_revisions(head, current)]
    return list(reversed(revisions))


def _set_read_only(connection) -> None:
    if connection.dialect.name == "postgresql":
        connection.execute(text("SET TRANSACTION READ ONLY"))
    else:  # SQLite: only used by the automated tests
        connection.exec_driver_sql("PRAGMA query_only = ON")


def run_preflight(database_url: str, fingerprint: str) -> dict:
    engine = create_engine(database_url, future=True, poolclass=NullPool)
    try:
        with engine.connect() as connection:
            _set_read_only(connection)
            tables = set(inspect(connection).get_table_names())
            current = None
            if "alembic_version" in tables:
                current = connection.execute(
                    text("SELECT version_num FROM alembic_version")
                ).scalar_one_or_none()
            pending = _pending_revisions(current)
            blockers: list[str] = []
            legacy_total = 0
            invalid_ids: list[int] = []
            if BUDGET_MIGRATION in pending and "limites" in tables:
                migration = _load_budget_migration()
                rows = migration._legacy_rows(connection)
                legacy_total = len(rows)
                for row in rows:
                    try:
                        migration._validate_legacy(row)
                    except RuntimeError:
                        invalid_ids.append(int(row["id"]))
                if invalid_ids:
                    blockers.append(
                        f"{len(invalid_ids)} linha(s) de limites invalidas bloqueiam {BUDGET_MIGRATION}"
                    )
            connection.rollback()
    finally:
        engine.dispose()
    return {
        "fingerprint": fingerprint,
        "current_revision": current,
        "pending_revisions": pending,
        "legacy_budget_rows": legacy_total,
        "legacy_budget_invalid_ids": invalid_ids,
        "drops_legacy_limites_table": BUDGET_MIGRATION in pending,
        "blockers": blockers,
        "safe_to_migrate": not blockers,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--expect-fingerprint",
        help="Refuse to inspect unless the target matches this fingerprint.",
    )
    args = parser.parse_args(argv)
    try:
        database_url = get_database_url(migration=True)
        fingerprint = database_target_fingerprint(migration=True)
    except RuntimeError as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=False))
        return 2
    if args.expect_fingerprint and args.expect_fingerprint != fingerprint:
        print(json.dumps({
            "error": "Fingerprint do banco diferente do esperado; nada foi lido.",
            "fingerprint": fingerprint,
        }, ensure_ascii=False))
        return 2
    report = run_preflight(database_url, fingerprint)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["safe_to_migrate"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
