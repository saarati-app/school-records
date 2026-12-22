"""Render server-generated Arabic accountability HTML without loading external resources."""
import sys
import base64
from pathlib import Path
from weasyprint import HTML


# Only the immutable repository Ministry logo can be loaded; no URLs, files,
# arbitrary data URIs, or other network/local resources are permitted.
logo_bytes = (Path(__file__).resolve().parent.parent / "moe-logo4955.png").read_bytes()
logo_url = "data:image/png;base64," + base64.b64encode(logo_bytes).decode("ascii")


def no_external_resources(url, *args, **kwargs):
    if url == logo_url:
        return {"string": logo_bytes, "mime_type": "image/png"}
    raise ValueError("External PDF resources are disabled")


data = sys.stdin.buffer.read(1_048_577)
if len(data) > 1_048_576:
    sys.exit(2)

pdf = HTML(string=data.decode("utf-8"), url_fetcher=no_external_resources).write_pdf()
sys.stdout.buffer.write(pdf)
