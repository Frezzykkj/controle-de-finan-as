import os
import subprocess
import sys
import unittest
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
_PROBE = (
    "import sys; sys.path.insert(0, '.');"
    "from backend.main import app;"
    "print(app.openapi_url, app.docs_url, app.redoc_url)"
)


def _app_urls_for(environment: dict[str, str]) -> str:
    env = {
        key: value
        for key, value in os.environ.items()
        if key not in {"APP_ENV", "VERCEL_ENV"}
    }
    # Never let the probe pick up real credentials from a local .env file.
    env.update({"DATABASE_URL": "", "GROQ_API_KEY": "", "OPENAI_API_KEY": ""})
    env.update(environment)
    completed = subprocess.run(
        [sys.executable, "-c", _PROBE],
        cwd=PROJECT_ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=True,
    )
    return completed.stdout.strip().splitlines()[-1]


class ProductionSurfaceTests(unittest.TestCase):
    def test_api_explorer_is_disabled_in_production(self):
        self.assertEqual(_app_urls_for({"APP_ENV": "production"}), "None None None")
        self.assertEqual(
            _app_urls_for({"APP_ENV": "development", "VERCEL_ENV": "production"}),
            "None None None",
        )

    def test_api_explorer_stays_available_outside_production(self):
        self.assertEqual(
            _app_urls_for({"APP_ENV": "development", "VERCEL_ENV": "preview"}),
            "/openapi.json /docs /redoc",
        )


if __name__ == "__main__":
    unittest.main()
