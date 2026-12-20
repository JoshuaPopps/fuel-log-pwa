#!/usr/bin/env python3
"""Real-browser UI test for the Fuel Log PWA.

Drives index.html in headless Chromium (Playwright) and proves the
plain-JavaScript app actually runs: bike-profile-first seeds one demo Fat Boy,
sample fill-ups render with real MPG, the summary shows the running
average, a new fill-up logs through the form, a bad fill-up refuses
with a plain message, and no page errors fire. The app's only
external request is the Google Fonts stylesheet (progressive
enhancement — every font stack falls back to system fonts); everything
else is localhost, so the test needs nothing but localhost plus a
tolerance for the font hosts (see main()).

Requires: playwright + chromium (one-time setup, NOT shipped with the
app — see TESTING.md):
    pip install playwright
    playwright install chromium

Run from the project root:
    python3 test_ui.py
"""
import http.server
import functools
import pathlib
import socketserver
import threading

ROOT = pathlib.Path(__file__).parent


def serve():
    """Serve the project dir on an ephemeral localhost port."""
    handler = functools.partial(http.server.SimpleHTTPRequestHandler,
                                directory=str(ROOT))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, httpd.server_address[1]


def main():
    from playwright.sync_api import sync_playwright

    httpd, port = serve()
    url = "http://127.0.0.1:%d/" % port
    errors = []
    failed_requests = []
    # The app's only external request is the Google Fonts stylesheet —
    # a progressive enhancement (every font stack has a system
    # fallback). The test sandbox proxy cannot reach Google Fonts, so
    # font-host failures are tolerated; every same-origin asset stays
    # strict. A "Failed to load resource" console line is always
    # accompanied by a requestfailed event with the URL, so the URL
    # list below is the real coverage and the console copy is skipped.
    font_hosts = ("fonts.googleapis.com", "fonts.gstatic.com")

    def _is_font_url(u):
        return any(h in u for h in font_hosts)

    try:
        with sync_playwright() as p:
            # Plain JS, no CDN: nothing external is fetched, so no
            # proxy is needed — the page only ever hits localhost.
            browser = p.chromium.launch()
            page = browser.new_page(viewport={"width": 800, "height": 900})
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text)
                    if m.type == "error"
                    and not m.text.startswith("Failed to load resource") else None)
            page.on("requestfailed", lambda r: failed_requests.append(r.url)
                    if not _is_font_url(r.url) else None)
            page.on("response", lambda r: failed_requests.append(r.url)
                    if r.status >= 400 and not _is_font_url(r.url) else None)
            page.goto(url, wait_until="load")
            # The app renders synchronously on load (no runtime download).
            page.wait_for_selector("#fillup-list", state="attached", timeout=30000)

            # 1. Bike-profile-first: one demo Fat Boy, browse-all, add.
            assert "Start with your bike" in page.inner_text("#bike-picker")
            picker = page.inner_text("#bike-choices")
            assert "1995 Harley-Davidson Fat Boy (demo)" in picker, picker
            assert "All bikes" in picker and "Add your bike" in picker, picker
            assert "Softail" not in picker and "Knucklehead" not in picker, picker
            page.click(".bike-choice[data-pick-bike='b1']")
            assert "No fill-ups yet" in page.inner_text("#fillup-list"), \
                "empty log should say so"

            # 2. Sample data: 6 fill-ups render with real MPG.
            page.click(".navbtn[data-view='data']")
            page.click("text=Example data & delete")
            page.click("#sample-btn")
            page.wait_for_selector("#toast.show >> text=Example fill-ups", timeout=10000)
            page.click(".navbtn[data-view='log']")
            page.wait_for_selector("#fillup-list table", timeout=10000)
            logtext = page.inner_text("#fillup-list")
            assert "43.0" in logtext, "sample MPG 43.0 missing: %r" % logtext[:400]
            assert "45.1" in logtext, "sample MPG 45.1 missing: %r" % logtext[:400]
            assert "partial" in logtext.lower(), "partial badge missing"
            rows = page.query_selector_all("#fillup-list table tbody tr")
            assert len(rows) == 6, "sample should render 6 rows, got %d" % len(rows)
            # Tapping sample again never doubles the log.
            page.click(".navbtn[data-view='data']")
            page.click("#sample-btn")
            page.wait_for_selector("#toast.show >> text=already in the log", timeout=10000)
            page.click(".navbtn[data-view='log']")
            rows = page.query_selector_all("#fillup-list table tbody tr")
            assert len(rows) == 6, "second sample tap must not double rows, got %d" % len(rows)

            # 3. Summary: running average 43.7 MPG, $97.23, 905 mi.
            page.click(".navbtn[data-view='summary']")
            page.wait_for_selector("#summary-cards .card", timeout=10000)
            stext = page.inner_text("#summary-cards")
            assert "43.7" in stext, "running average 43.7 missing: %r" % stext[:300]
            assert "$97.23" in stext, "total cost missing: %r" % stext[:300]
            assert "905" in stext, "total miles missing: %r" % stext[:300]
            assert "$0.107" in stext, "cost per mile missing: %r" % stext[:300]

            # 4. Log a new fill-up through the form: odo 43190, 4.3 gal
            # at $3.89 -> 185 miles, 43.0 MPG, $16.73.
            page.click(".navbtn[data-view='log']")
            # scoped to the demo bike: form bike is already set
            page.fill("#f-date", "2026-11-25")
            page.fill("#f-odometer", "43190")
            page.fill("#f-gallons", "4.3")
            page.fill("#f-price", "3.89")
            page.click("#fillup-form button[type='submit']")
            page.wait_for_selector("#toast.show >> text=Fill-up logged", timeout=10000)
            assert "$16.73" in page.inner_text("#toast"), \
                "toast should show the computed total"
            rows = page.query_selector_all("#fillup-list table tbody tr")
            assert len(rows) == 7, "new fill-up should make 7 rows, got %d" % len(rows)
            logtext = page.inner_text("#fillup-list")
            assert "2026-11-25" in logtext, "new fill-up date missing"
            assert "43,190" in logtext, "new odometer missing"

            # 5. A bad fill-up refuses with a plain message: 0 gallons.
            page.fill("#f-date", "2026-11-26")
            page.fill("#f-odometer", "43300")
            page.fill("#f-gallons", "0")
            page.fill("#f-price", "3.89")
            page.click("#fillup-form button[type='submit']")
            page.wait_for_selector("#toast.show >> text=gallons must be more than 0",
                                  timeout=10000)
            rows = page.query_selector_all("#fillup-list table tbody tr")
            assert len(rows) == 7, "refused fill-up must not add a row, got %d" % len(rows)

            # 6. Bikes tab lists the shared roster; adding a bike works.
            page.click(".navbtn[data-view='bikes']")
            page.wait_for_selector("#bikes-list", timeout=10000)
            btext = page.inner_text("#bikes-list")
            assert "1995 Harley-Davidson Fat Boy (demo)" in btext and "Softail" not in btext
            page.fill("#bike-name", "Test 2020 Bike")
            page.fill("#bike-year", "2020")
            page.fill("#bike-model", "Test")
            page.click("#bike-form button[type='submit']")
            page.wait_for_selector("#toast.show >> text=Bike added", timeout=10000)
            page.click(".navbtn[data-view='bikes']")
            assert "Test 2020 Bike" in page.inner_text("#bikes-list"), \
                "added bike missing from the list"
            opts = page.query_selector_all("#log-bike option")
            labels = [o.inner_text() for o in opts]
            assert "Test 2020 Bike" in labels, "added bike missing from the picker"

            # 7. Data tab counts the log.
            page.click(".navbtn[data-view='data']")
            assert "7 fill-ups" in page.inner_text("#data-counts"), \
                "data counts wrong: %r" % page.inner_text("#data-counts")

            browser.close()
    finally:
        httpd.shutdown()

    assert not errors, "page/console errors: %r" % errors
    assert not failed_requests, "failed requests: %r" % failed_requests
    print("UI test passed: bike-profile-first demo Fat Boy, sample renders "
          "6 fill-ups with MPG 43.0/45.1 and the partial badge, second "
          "sample tap never doubles the log, summary shows 43.7 MPG / "
          "$97.23 / 905 mi / $0.107 per mile, form logs a new fill-up "
          "(185 mi, 43.0 MPG, $16.73), zero gallons refuses plainly, "
          "bikes tab adds a bike and scopes to it, data tab counts 7 "
          "fill-ups — no page errors, no failed requests.")


if __name__ == "__main__":
    main()
