#!/usr/bin/env python3
"""Verify a DUKA_HANDOFF_PREVIEW HTML file in WebKit2GTK (run via xvfb-run -a)."""
import json
import os
import sys

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import GLib, Gtk, WebKit2


def main() -> int:
    if len(sys.argv) != 2:
        print("Usage: webkit-check.py PATH_TO_PREVIEW_HTML", file=sys.stderr)
        return 2
    path = os.path.abspath(sys.argv[1])
    view = WebKit2.WebView()
    view.get_settings().set_enable_write_console_messages_to_stdout(True)
    win = Gtk.Window()
    win.set_default_size(1280, 900)
    win.add(view)
    win.show_all()

    state = {"done": False, "res": None}

    def poll() -> bool:
        def cb(obj, result, _):
            try:
                val = obj.evaluate_javascript_finish(result).to_string()
                data = json.loads(val)
                if data.get("result"):
                    state["done"] = True
                    state["res"] = data
                    Gtk.main_quit()
            except Exception as exc:
                print(f"WebKit eval error: {exc}", file=sys.stderr)

        view.evaluate_javascript(
            'JSON.stringify({result:document.documentElement.dataset.result||null,'
            'title:document.title,sections:document.querySelectorAll("section").length})',
            -1,
            None,
            None,
            None,
            cb,
            None,
        )
        return not state["done"]

    def on_timeout() -> bool:
        print("WebKit timeout waiting for layout result", file=sys.stderr)
        Gtk.main_quit()
        return False

    view.load_uri("file://" + path)
    GLib.timeout_add(250, poll)
    GLib.timeout_add(15000, on_timeout)
    Gtk.main()
    print(json.dumps({
        "webkit": f"{WebKit2.get_major_version()}.{WebKit2.get_minor_version()}.{WebKit2.get_micro_version()}",
        **(state["res"] or {"result": "timeout"}),
    }))
    return 0 if state["res"] and state["res"].get("result") == "pass" else 1


if __name__ == "__main__":
    raise SystemExit(main())
