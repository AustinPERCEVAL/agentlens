import os
import time
import urllib.request
import urllib.error
from collections import Counter

key = os.environ["AL_KEY"]
base = os.environ.get("AL_URL", "http://localhost:8000")
codes = Counter()
retry_after = None

start = time.time()
for _ in range(1300):
    req = urllib.request.Request(
        base + "/v1/traces",
        data=b"",
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/x-protobuf",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req) as resp:
            codes[resp.status] += 1
    except urllib.error.HTTPError as e:
        codes[e.code] += 1
        if e.code == 429 and retry_after is None:
            retry_after = e.headers.get("Retry-After")

print("seconds:", round(time.time() - start, 1))
print("status counts:", dict(codes))
print("Retry-After on first 429:", retry_after)