"""Checks that every info-popup hook in the page has matching popup text."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / "app" / "templates" / "index.html"
HELP_JS = ROOT / "app" / "static" / "js" / "help.js"


def test_every_data_help_key_has_popup_text():
    hooks = set(re.findall(r'data-help="([\w-]+)"', INDEX.read_text()))
    # Popup entries are written as `    key: {` inside the HELP object.
    entries = set(re.findall(r"^    ([\w-]+): \{", HELP_JS.read_text(), re.MULTILINE))

    assert hooks, "index.html should have at least one data-help hook"
    assert hooks <= entries, f"Missing popup text for: {sorted(hooks - entries)}"


def test_help_script_is_loaded_before_main():
    html = INDEX.read_text()
    assert html.index("static/js/help.js") < html.index("static/js/main.js")
