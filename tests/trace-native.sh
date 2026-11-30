#!/bin/sh
# Linux or macOS host with the matching SDK headers; no modem. Captures for ~6 s, then stops early.
set -eu
: "${RIL_INC:?directory containing ql_nw.h}"
src=$(cd "$(dirname "$0")/.." && pwd)
d=$(mktemp -d); trap 'rm -rf "$d"' EXIT
cc -std=gnu11 -Wall -Wextra -Werror -pthread -I"$RIL_INC" \
    -DTRACE_FILE="\"$d/capture.json\"" -DMODEM_LOCK="\"$d/lock\"" \
    "$src/backend/cellular/src/dlink-cell-diag.c" "$src/tests/trace-fake.c" -o "$d/diag"
"$d/diag" trace 31 && { echo 'unexpected duration accepted' >&2; exit 1; } || :
"$d/diag" trace 30 &
pid=$!
sleep 6
kill -TERM "$pid"
wait "$pid"
python3 - "$d/capture.json" <<'PY'
import json, sys
c = json.load(open(sys.argv[1]))
assert c["ended"] >= c["started"] > 0 and c["seconds"] == 30 and c["dropped"] == 0
assert c["channels"] == {"registration": True, "signal": True, "cell": True, "rrc": True, "reject": True, "throughput": True}
types = [e["type"] for e in c["events"]]
for kind in ("baseline", "registration", "rrc", "cell", "reject", "signal"):
    assert kind in types, kind
rrc = next(e for e in c["events"] if e["type"] == "rrc")
assert (rrc["mode"], rrc["state"], rrc["access"], rrc["core"]) == (1, 8, 5, 1)
reject = next(e for e in c["events"] if e["type"] == "reject")
# The modem's PLMN bytes are not trusted as a JSON string.
assert (reject["service"], reject["mm"], reject["mm_tries"], reject["auth"], reject["plmn"]) == (9, 15, 2, 0, "46001")
nr = [s for s in c["series"] if s["rat"] == "NR"]
lte = [s for s in c["series"] if s["rat"] == "LTE"]
# Two reports in one second collapse to the latest; a report a second later is a new sample.
assert len(nr) in (2, 3) and nr[-1]["dl"] == 300 and nr[-1]["ul_bler"] == 3
if len(nr) == 2:
    assert nr[0]["dl"] == 200 and nr[0]["dl_grant"] == 950
assert len(lte) == 1 and lte[0]["dl_bler"] is None and lte[0]["ul_bler"] == 0
start, now = c["counters"]["start"], c["counters"]["now"]
assert start and now and c["counters"]["at"] >= c["started"]
assert int(now["nr_rach"]["attempt"]) > int(start["nr_rach"]["attempt"])
assert int(now["nr_ho"]["attempt"]) > int(start["nr_ho"]["attempt"])
print("PASS: six callback channels, per-second MAC throughput with BLER bounds, counter baseline and refresh, early stop")
PY
