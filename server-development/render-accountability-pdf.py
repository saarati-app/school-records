"""Render server-generated Arabic accountability HTML without loading external resources."""
import sys
from weasyprint import HTML


def no_external_resources(_url, *args, **kwargs):
    raise ValueError("External PDF resources are disabled")


data = sys.stdin.buffer.read(1_048_577)
if len(data) > 1_048_576:
    sys.exit(2)

pdf = HTML(string=data.decode("utf-8"), url_fetcher=no_external_resources).write_pdf()
sys.stdout.buffer.write(pdf)
