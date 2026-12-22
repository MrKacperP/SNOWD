#!/bin/bash
# Redraws assets/fuzzy/*.webp from fuzzy-penguin.html. Needs ben-browse (headless Chrome).
cd "$(dirname "$0")/.." && DIR=$PWD ben-browse <<'PY'
import base64, os, pathlib
root = pathlib.Path(os.environ["DIR"])
page.set_viewport_size({"width": 1000, "height": 1000})
page.goto(f"file://{root}/scripts/fuzzy-penguin.html")
page.wait_for_function("window.ready")
for name, url in page.evaluate("Object.fromEntries(Object.entries(layers).map(([k, c]) => [k, c.toDataURL('image/webp', 0.88)]))").items():
    data = base64.b64decode(url.split(",")[1])
    (root / "assets/fuzzy" / f"{name}.webp").write_bytes(data)
    print(name, len(data) // 1024, "KB")
if os.environ.get("PREVIEW"): page.screenshot(path=os.environ["PREVIEW"])
PY
