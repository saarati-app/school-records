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
    if issuer_bytes is not None and url == "hani-pdf-stamp:issuer":
        return {"string": issuer_bytes, "mime_type": issuer_type}
    raise ValueError("External PDF resources are disabled")


# Only two named immutable raster resources are accepted. The old envelope remains valid.
data = sys.stdin.buffer.read(1_500_001)
if len(data) > 1_500_000:
    sys.exit(2)

stamp_bytes = None
stamp_type = None
issuer_bytes = None
issuer_type = None

def validated_stamp(stamp):
    if not isinstance(stamp, dict) or set(stamp) != {"type", "data"} or stamp["type"] not in ("image/png", "image/jpeg") or not isinstance(stamp["data"], str):
        sys.exit(2)
    content = base64.b64decode(stamp["data"], validate=True)
    if not 45 <= len(content) <= 320000:
        sys.exit(2)
    mime = stamp["type"]
    expected_format = "PNG" if mime == "image/png" else "JPEG"
    Image.MAX_IMAGE_PIXELS = 4_194_304
    with Image.open(BytesIO(content)) as picture:
        if picture.format != expected_format or not 1 <= picture.width <= 2048 or not 1 <= picture.height <= 2048:
            sys.exit(2)
        picture.verify()
    return content, mime

if sys.argv[1:] in (["--school-stamp"], ["--issuer-stamp"]):
    envelope = json.loads(data.decode("utf-8"))
    dual = sys.argv[1:] == ["--issuer-stamp"]
    expected = {"html", "stamp", "issuerStamp"} if dual else {"html", "stamp"}
    if set(envelope) != expected or not isinstance(envelope["html"], str):
        sys.exit(2)
    if envelope["stamp"] is not None or not dual:
        stamp_bytes, stamp_type = validated_stamp(envelope["stamp"])
    if dual:
        issuer_bytes, issuer_type = validated_stamp(envelope["issuerStamp"])
    html = envelope["html"]
elif sys.argv[1:]:
    sys.exit(2)
else:
    html = data.decode("utf-8")

pdf = HTML(string=html, url_fetcher=no_external_resources).write_pdf()
sys.stdout.buffer.write(pdf)

