"""Live Alembic head for the PostgreSQL gates.

Each gate upgrades to "head" and then checks the recorded version. Pinning the
head that existed when a gate was written made every gate fail as soon as a
newer migration landed, so they read the chain's real head instead.
"""

from alembic.script import ScriptDirectory

from database.migrations import get_alembic_config


def current_head() -> str:
    return ScriptDirectory.from_config(get_alembic_config()).get_current_head()
