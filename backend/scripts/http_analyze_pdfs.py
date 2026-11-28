"""POST the 5 test PDFs to the RUNNING API (same path the browser uses). Costs tokens."""

from __future__ import annotations

import sys
import time
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent))
from repro_extract_pdfs import load_test_pdfs

BASE = "http://localhost:8000"


def main() -> None:
    docs = load_test_pdfs()
    payload = {
        "project_id": "http-repro",
        "documents": [d.model_dump(mode="json") for d in docs],
    }
    started = time.perf_counter()
    try:
        r = httpx.post(
            f"{BASE}/api/projects/analyze",
            json=payload,
            headers={"Origin": "http://localhost:3000"},
            timeout=httpx.Timeout(900.0, connect=10.0),
        )
    except Exception as e:  # noqa: BLE001
        print(f"REQUEST FAILED after {time.perf_counter() - started:.0f}s: {type(e).__name__}: {e}")
        raise
    secs = time.perf_counter() - started
    print(f"HTTP {r.status_code} in {secs:.0f}s, bytes={len(r.content)}")
    print("CORS header:", r.headers.get("access-control-allow-origin"))
    if r.status_code != 200:
        print("detail:", r.text[:800])
    else:
        data = r.json()
        print("ledger:", len(data.get("ledger", [])))
        for s in data.get("agent_steps", []):
            print(f"  {s['agent_id']}: {s['status']} {s.get('error') or ''}")


if __name__ == "__main__":
    main()
