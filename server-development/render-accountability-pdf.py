"""Render trusted server HTML without external resources."""
import sys
import base64
import json
from io import BytesIO
from PIL import Image
from pathlib import Path
from weasyprint import HTML


# The immutable Ministry logo is the only default resource. For selected assignment or weekly records
# the server may explicitly pass one immutable school stamp image.
# No arbitrary URLs, files, data URIs, or network/local resources are permitted.
logo_bytes = (Path(__file__).resolve().parent.parent / "moe-logo4955.png").read_bytes()
logo_url = "data:image/png;base64," + base64.b64encode(logo_bytes).decode("ascii")
stamp_url = "hani-pdf-stamp:school"


def no_external_resources(url, *args, **kwargs):
    if url == logo_url:
        return {"string": logo_bytes, "mime_type": "image/png"}
    if stamp_bytes is not None and url == stamp_url:
        return {"string": stamp_bytes, "mime_type": stamp_type}
    raise ValueError("External PDF resources are disabled")


data = sys.stdin.buffer.read(1_048_577)
if len(data) > 1_048_576:
    sys.exit(2)

stamp_bytes = None
stamp_type = None
if sys.argv[1:] == ["--school-stamp"]:
    envelope = json.loads(data.decode("utf-8"))
    if set(envelope) != {"html", "stamp"} or not isinstance(envelope["html"], str) or not isinstance(envelope["stamp"], dict):
        sys.exit(2)
    stamp = envelope["stamp"]
    if set(stamp) != {"type", "data"} or stamp["type"] not in ("image/png", "image/jpeg") or not isinstance(stamp["data"], str):
        sys.exit(2)
    stamp_bytes = base64.b64decode(stamp["data"], validate=True)
    if not 45 <= len(stamp_bytes) <= 320000:
        sys.exit(2)
    stamp_type = stamp["type"]
    expected_format = "PNG" if stamp_type == "image/png" else "JPEG"
    # Strictly decode only a bounded raster image, never an SVG or an arbitrary URL.
    Image.MAX_IMAGE_PIXELS = 4_194_304
    with Image.open(BytesIO(stamp_bytes)) as picture:
        if picture.format != expected_format or not 1 <= picture.width <= 2048 or not 1 <= picture.height <= 2048:
            sys.exit(2)
        picture.verify()
    html = envelope["html"]
elif sys.argv[1:]:
    sys.exit(2)
else:
    html = data.decode("utf-8")

pdf = HTML(string=html, url_fetcher=no_external_resources).write_pdf()
sys.stdout.buffer.write(pdf)
