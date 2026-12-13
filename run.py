"""Flask application entry point."""

import os

from app import create_app

app = create_app()

if __name__ == "__main__":
    # Debug mode is opt-in: set FLASK_DEBUG=1 for local development.
    debug = os.environ.get("FLASK_DEBUG", "").lower() in ("1", "true", "yes")
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=debug)
