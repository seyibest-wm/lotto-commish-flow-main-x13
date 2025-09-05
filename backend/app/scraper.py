# app/scraper.py
from datetime import date
from typing import List, Tuple, Dict
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

# Helper: robust text getter
def _txt(el):
    return el.get_text(strip=True) if el else ""

def login_and_navigate(base_url: str, username: str, password: str):
    """
    Returns (browser, page). Caller must close browser.
    """
    p = sync_playwright().start()
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()

    # 1) Login page
    page.goto(f"{base_url}/login.aspx", wait_until="domcontentloaded")
    # Common ASP.NET login inputs — tighten selectors after first test run
    page.fill('input[name="UserName"], input#UserName', username)
    page.fill('input[name="Password"], input#Password', password)
    # Login button could be <input type="submit"> or <button>
    # Try both patterns:
    clicked = False
    for sel in ['input[type="submit"]', 'button:has-text("Log in")', 'text="Log in"']:
        try:
            page.click(sel, timeout=1500)
            clicked = True
            break
        except PWTimeout:
            continue
    if not clicked:
        raise RuntimeError("Login button not found. Update selector.")

    page.wait_for_load_state("networkidle")

    # 2) Go to SummarySheet
    page.goto(f"{base_url}/SummarySheet.aspx", wait_until="networkidle")
    return p, browser, page

def select_game_and_date(page, game_id: int, when: date):
    """
    - Select the Ghana game by value in the dropdown
    - Set the date
    - Click Fill Grid
    """
    # GAME SELECT — make the selector more specific if the page has multiple <select>
    page.select_option("select", value=str(game_id))

    # DATE — many WebForms pages keep a plain text input bound to the calendar.
    # Try common patterns; adjust the selector to the real one you see in DevTools.
    date_str = when.strftime("%d/%m/%Y")  # adjust if the site expects a different format
    found = False
    for sel in [
        'input[name="txtDate"]',
        'input#txtDate',
        'input[name*="Date"]',
        'input[type="text"]'
    ]:
        try:
            page.fill(sel, date_str, timeout=1000)
            found = True
            break
        except PWTimeout:
            continue
    if not found:
        # If only a calendar widget exists, you may need to click it and pick the day.
        # Keep this fallback as a TODO if fill() fails on your target page.
        pass

    # FILL GRID
    # Common variants: <input value="Fill Grid"> or <button> text
    clicked = False
    for sel in ['input[value="Fill Grid"]', 'button:has-text("Fill Grid")', 'text="Fill Grid"']:
        try:
            page.click(sel, timeout=1500)
            clicked = True
            break
        except PWTimeout:
            continue
    if not clicked:
        raise RuntimeError("Fill Grid button not found. Update selector.")

    page.wait_for_load_state("networkidle")

def parse_summary_table(html: str) -> List[Tuple[str, float]]:
    """
    Returns list of (sub_agent_id, net_sales)
    """
    soup = BeautifulSoup(html, "lxml")

    # Find the main results table. Prefer a specific id/class if you know it.
    table = soup.find("table")
    if not table:
        return []

    # Build header index
    headers = [th.get_text(strip=True) for th in table.find_all("th")]
    if not headers:
        # Some pages render headers as first <tr> with <td><b>...</b>
        head_tr = table.find("tr")
        if head_tr:
            headers = [td.get_text(strip=True) for td in head_tr.find_all(["td", "th"])]

    def _find_col(colnames):
        # return first match idx
        colnames_lower = [c.lower() for c in colnames]
        for i, h in enumerate(headers):
            if h.lower() in colnames_lower:
                return i
        return None

    idx_sub = _find_col(["Sub-Agent", "Sub Agent", "Sub-Agent ID", "Sub Agent ID"])
    idx_net = _find_col(["Net Sales", "NetSales", "Net"])

    if idx_sub is None or idx_net is None:
        # Try a more permissive scan of rows with known labels
        pass

    rows_out: List[Tuple[str, float]] = []
    body_trs = table.find_all("tr")[1:]  # skip header
    for tr in body_trs:
        tds = tr.find_all("td")
        if len(tds) < 2:
            continue
        try:
            sub = tds[idx_sub].get_text(strip=True) if idx_sub is not None else tds[0].get_text(strip=True)
            net_raw = tds[idx_net].get_text(strip=True) if idx_net is not None else tds[-1].get_text(strip=True)
            net = float(net_raw.replace(",", "").replace("₦", "").strip() or "0")
            if sub:
                rows_out.append((sub, net))
        except Exception:
            continue

    return rows_out

def fetch_ghana_for_date(base_url: str, game_id: int, when: date, username: str, password: str) -> Dict:
    """
    High-level one-shot: login → summary → select (game/date) → parse → close
    Returns: { 'game_id': ..., 'rows': [(sub_agent_id, net_sales), ...] }
    """
    p = browser = page = None
    try:
        p, browser, page = login_and_navigate(base_url, username, password)
        select_game_and_date(page, game_id, when)
        html = page.content()
        rows = parse_summary_table(html)
        return {"game_id": game_id, "rows": rows}
    finally:
        if browser:
            browser.close()
        if p:
            p.stop()
