"""Read fixed psql table-marker stream; preserve per-table SHA-256 of exact lines."""
import hashlib
import pathlib
import re
import sys

output = pathlib.Path(sys.argv[1])
prefix = sys.argv[2]
tables = sys.argv[3:]
if not re.fullmatch(r'[A-Za-z0-9_.-]+', prefix) or not tables or any(not re.fullmatch(r'[a-z_][a-z0-9_]*', t) for t in tables):
    raise SystemExit('Invalid digest destination')
index = -1
digest = None
for line in sys.stdin.buffer:
    if line.startswith(b'HANI_TABLE_BEGIN '):
        name = line.rstrip(b'\n').decode('ascii').split(' ', 1)[1]
        if digest is not None:
            (output / (prefix + '.' + tables[index])).write_text(digest.hexdigest() + '\n')
        index += 1
        if index >= len(tables) or name != tables[index]:
            raise SystemExit('Unexpected table marker')
        digest = hashlib.sha256()
    else:
        if digest is None or not line.startswith(b'{') or not line.endswith(b'\n'):
            raise SystemExit('Invalid row stream')
        digest.update(line)
if index != len(tables) - 1 or digest is None:
    raise SystemExit('Missing table marker')
(output / (prefix + '.' + tables[index])).write_text(digest.hexdigest() + '\n')
