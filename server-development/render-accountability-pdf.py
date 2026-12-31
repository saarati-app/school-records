"""Render trusted server HTML without external resources.

The server may keep a bounded worker alive to amortize Python/WeasyPrint startup.
Each frame gets a brand-new HTML document and resource resolver; pixels and
stamp resources never carry into the next request. The single-shot CLI remains
available for compatibility, and both modes apply the same input validation.
"""
import base64
import json
import struct
import sys
from io import BytesIO
from pathlib import Path
from PIL import Image
from weasyprint import HTML, CSS
from weasyprint.text.fonts import FontConfiguration

logo_bytes = (Path(__file__).resolve().parent.parent / "moe-logo4955.png").read_bytes()
logo_url = "data:image/png;base64," + base64.b64encode(logo_bytes).decode("ascii")
stamp_url = "hani-pdf-stamp:school"
font_dir = Path(__file__).resolve().parent.parent / "clean-v5" / "fonts"
school_fonts = {f"hani-pdf-font:{weight}": (font_dir / f"NotoNaskhArabic-{style}.ttf").read_bytes()
                for weight, style in ((400, "Regular"), (700, "Bold"))}
school_font_css = "".join(
    '@font-face {font-family: "Noto Naskh Arabic"; font-style: normal; '
    f'font-weight: {weight}; src: url("hani-pdf-font:{weight}") format("truetype");}}'
    for weight in (400, 700)
)
MAX_INPUT = 1_500_000
MAX_OUTPUT = 5 * 1024 * 1024


def validated_stamp(stamp):
    if not isinstance(stamp, dict) or set(stamp) != {"type", "data"} or stamp["type"] not in ("image/png", "image/jpeg") or not isinstance(stamp["data"], str):
        raise ValueError("Invalid stamp")
    content = base64.b64decode(stamp["data"], validate=True)
    if not 45 <= len(content) <= 320000:
        raise ValueError("Invalid stamp length")
    mime = stamp["type"]
    expected_format = "PNG" if mime == "image/png" else "JPEG"
    Image.MAX_IMAGE_PIXELS = 4_194_304
    with Image.open(BytesIO(content)) as picture:
        if picture.format != expected_format or not 1 <= picture.width <= 2048 or not 1 <= picture.height <= 2048:
            raise ValueError("Invalid stamp image")
        picture.verify()
    return content, mime


def render(data, mode):
    if len(data) > MAX_INPUT:
        raise ValueError("PDF input too large")
    stamp_bytes = stamp_type = issuer_bytes = issuer_type = None
    if mode in (1, 2):
        envelope = json.loads(data.decode("utf-8"))
        expected = {"html", "stamp", "issuerStamp"} if mode == 2 else {"html", "stamp"}
        if not isinstance(envelope, dict) or set(envelope) != expected or not isinstance(envelope["html"], str):
            raise ValueError("Invalid stamp envelope")
        if envelope["stamp"] is not None or mode == 1:
            stamp_bytes, stamp_type = validated_stamp(envelope["stamp"])
        if mode == 2:
            issuer_bytes, issuer_type = validated_stamp(envelope["issuerStamp"])
        html = envelope["html"]
    elif mode == 0:
        html = data.decode("utf-8")
    else:
        raise ValueError("Invalid renderer mode")

    def no_external_resources(url, *args, **kwargs):
        if url in school_fonts:
            return {"string": school_fonts[url], "mime_type": "font/ttf"}
        if url == logo_url:
            return {"string": logo_bytes, "mime_type": "image/png"}
        if stamp_bytes is not None and url == stamp_url:
            return {"string": stamp_bytes, "mime_type": stamp_type}
        if issuer_bytes is not None and url == "hani-pdf-stamp:issuer":
            return {"string": issuer_bytes, "mime_type": issuer_type}
        raise ValueError("External PDF resources are disabled")

    # Each document has its own font config; the only new resources are the
    # immutable bundled public font faces. No untrusted URL can be fetched.
    font_config = FontConfiguration()
    typography = CSS(string=school_font_css, url_fetcher=no_external_resources, font_config=font_config)
    pdf = HTML(string=html, url_fetcher=no_external_resources).write_pdf(
        stylesheets=[typography], font_config=font_config)
    if not pdf.startswith(b"%PDF-") or len(pdf) > MAX_OUTPUT:
        raise ValueError("Invalid or oversized PDF")
    return pdf


def worker():
    # Four byte binary frame length, one byte mode and original bounded input.
    # Responses are a length followed by the final complete PDF. Zero denotes
    # a failed generation; retire the worker after any failed request.
    while True:
        prefix = sys.stdin.buffer.read(4)
        if not prefix:
            return
        if len(prefix) != 4:
            return
        length = struct.unpack(">I", prefix)[0]
        if not 1 <= length <= MAX_INPUT + 1:
            return
        frame = sys.stdin.buffer.read(length)
        if len(frame) != length:
            return
        try:
            result = render(frame[1:], frame[0])
        except Exception:
            sys.stdout.buffer.write(struct.pack(">I", 0))
            sys.stdout.buffer.flush()
            return
        sys.stdout.buffer.write(struct.pack(">I", len(result)))
        sys.stdout.buffer.write(result)
        sys.stdout.buffer.flush()
        # Drop references to the previous rendered content before blocking.
        del frame, result


if __name__ == "__main__":
    if sys.argv[1:] == ["--worker"]:
        worker()
    else:
        modes = {(): 0, ("--school-stamp",): 1, ("--issuer-stamp",): 2}
        if tuple(sys.argv[1:]) not in modes:
            sys.exit(2)
        data = sys.stdin.buffer.read(MAX_INPUT + 1)
        try:
            result = render(data, modes[tuple(sys.argv[1:])])
        except Exception:
            sys.exit(2)
        sys.stdout.buffer.write(result)
