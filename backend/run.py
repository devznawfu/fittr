import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")

from app import create_app

app = create_app()

if __name__ == "__main__":
    # Development server only (Docker and deployments use gunicorn). It still
    # restarts when the code changes, but Werkzeug's interactive debugger is
    # opt-in (FLASK_DEBUG=1): it shows stack traces and a code console, which
    # must never be reachable by anyone else. Listens on this machine only
    # unless HOST says otherwise.
    port = int(os.getenv("PORT", 5000))
    host = os.getenv("HOST", "127.0.0.1")
    debug = os.getenv("FLASK_DEBUG", "").lower() in ("true", "1")
    app.run(host=host, port=port, debug=debug, use_reloader=True)

