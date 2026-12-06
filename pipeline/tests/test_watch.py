"""watch.py (T31): a source watcher fetches each official URL, detects a new version, asks the update
agent (T24) for a proposal and sends one notification. It never writes knowledge.json.

The "official site" is a local HTTP server in a thread; no external request is made.
"""

import hashlib
import http.server
import json
import threading

import pytest

from navkb import watch
from navkb.paths import KNOWLEDGE_JSON

from test_update import edited_table


class Site:
    """A tiny web server: path -> (status, body). Records the requests and the webhook posts."""

    def __init__(self):
        self.pages: dict[str, tuple[int, bytes]] = {}
        self.posts: list[dict] = []
        site = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                status, body = site.pages.get(self.path, (404, b"not found"))
                self.send_response(status)
                self.send_header("ETag", '"' + hashlib.sha256(body).hexdigest()[:16] + '"')
                self.end_headers()
                self.wfile.write(body)

            def do_POST(self):
                length = int(self.headers.get("Content-Length", 0))
                site.posts.append(json.loads(self.rfile.read(length)))
                self.send_response(200)
                self.end_headers()

            def log_message(self, *args):
                pass

        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()


@pytest.fixture
def site():
    server = Site()
    yield server
    server.close()


def write_watchlist(tmp_path, entries):
    path = tmp_path / "watchlist.json"
    path.write_text(json.dumps(entries))
    return path


def entry(source_id, url, body=None):
    return {"id": source_id, "url": url, "sha256": hashlib.sha256(body).hexdigest() if body is not None else None}


def run(tmp_path, watchlist, site, **kwargs):
    return watch.watch_once(
        watchlist,
        incoming=tmp_path / "incoming",
        updates=tmp_path / "updates",
        webhook=f"{site.url}/hook",
        **kwargs,
    )


def test_unchanged_source_sends_nothing(tmp_path, site):
    site.pages["/d01.pdf"] = (200, b"plan 2026")
    watchlist = write_watchlist(tmp_path, [entry("D01", f"{site.url}/d01.pdf", b"plan 2026")])
    report = run(tmp_path, watchlist, site)
    assert report["changed"] == [] and report["errors"] == []
    assert site.posts == []
    assert not (tmp_path / "incoming").exists()


def test_first_fetch_records_a_baseline_without_notifying(tmp_path, site):
    site.pages["/d01.pdf"] = (200, b"plan 2026")
    watchlist = write_watchlist(tmp_path, [entry("D01", f"{site.url}/d01.pdf")])
    report = run(tmp_path, watchlist, site)
    assert report["baseline"] == ["D01"] and site.posts == []
    assert json.loads(watchlist.read_text(encoding="utf-8"))[0]["sha256"] == hashlib.sha256(b"plan 2026").hexdigest()


def test_changed_source_creates_a_proposal_and_one_notification(tmp_path, site, text_index):
    before = hashlib.sha256(KNOWLEDGE_JSON.read_bytes()).hexdigest()
    new_table = edited_table(tmp_path).read_bytes()
    site.pages["/table.xlsx"] = (200, new_table)
    watchlist = write_watchlist(tmp_path, [entry("T01", f"{site.url}/table.xlsx", b"old table")])
    report = run(tmp_path, watchlist, site, date="2026-12-05")

    assert report["changed"] == ["T01"] and report["errors"] == []
    downloaded = tmp_path / "incoming" / "T01" / "02_Cantonal_table.xlsx"
    assert downloaded.read_bytes() == new_table
    proposal = json.loads((tmp_path / "updates" / "2026-12-05-T01" / "proposal.json").read_text(encoding="utf-8"))
    assert proposal["status"] == "proposed"

    assert len(site.posts) == 1
    text = site.posts[0]["text"]
    assert "T01" in text and "1 permission" in text and "kb:apply" in text
    assert json.loads(watchlist.read_text(encoding="utf-8"))[0]["sha256"] == hashlib.sha256(new_table).hexdigest()
    assert hashlib.sha256(KNOWLEDGE_JSON.read_bytes()).hexdigest() == before


def test_changed_pdf_without_automatic_proposal_still_notifies(tmp_path, site):
    site.pages["/d01.pdf"] = (200, b"plan 2027")
    watchlist = write_watchlist(tmp_path, [entry("D01", f"{site.url}/d01.pdf", b"plan 2026")])
    report = run(tmp_path, watchlist, site)
    assert report["changed"] == ["D01"]
    assert len(site.posts) == 1 and "D01" in site.posts[0]["text"] and "review" in site.posts[0]["text"]
    assert not (tmp_path / "updates").exists()


def test_fetch_error_is_reported_not_treated_as_a_change(tmp_path, site):
    site.pages["/gone.pdf"] = (500, b"server error")
    watchlist = write_watchlist(
        tmp_path,
        [entry("D02", f"{site.url}/gone.pdf", b"klv"), entry("D03", "http://127.0.0.1:9/unreachable", b"x")],
    )
    report = run(tmp_path, watchlist, site)
    assert report["changed"] == []
    assert [error["id"] for error in report["errors"]] == ["D02", "D03"]
    assert site.posts == []
    stored = json.loads(watchlist.read_text(encoding="utf-8"))
    assert [item["sha256"] for item in stored] == [hashlib.sha256(b"klv").hexdigest(), hashlib.sha256(b"x").hexdigest()]


def test_default_watchlist_lists_every_source_with_a_url():
    entries = watch.watchlist_from_knowledge()
    ids = [item["id"] for item in entries]
    assert {"D01", "D02", "D03", "D04", "D05"} <= set(ids)
    assert all(item["url"].startswith("https://") for item in entries)
    assert "T01" not in ids  # the cantonal table has no public URL: it comes in by hand (kb:update)
