from playwright.sync_api import sync_playwright
import time

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={'width': 1400, 'height': 900})

    console_logs = []
    page.on('console', lambda m: console_logs.append(f"[{m.type}] {m.text}"))
    page.on('pageerror', lambda e: console_logs.append(f"[PAGEERROR] {e}"))

    page.goto('http://localhost:8765/?v=20261217m', wait_until='networkidle')
    page.wait_for_timeout(2000)

    print("\n=== STEP 1: Initial state ===")
    page.screenshot(path='bug_step1_initial.png', full_page=False)
    title = page.title()
    rows = page.locator('#trackList .trow').count()
    print(f"Title: {title}, Rows: {rows}, Console errors so far: {sum(1 for c in console_logs if 'error' in c.lower() or 'ERROR' in c)}")

    print("\n=== STEP 2: Click track 0 (屋顶) ===")
    page.locator('#trackList .trow').first.click()
    page.wait_for_timeout(4000)
    page.screenshot(path='bug_step2_after_click.png', full_page=False)

    now_title = page.evaluate('''() => {
      const el = document.querySelector('.nowplay-title, .player-track-name, [class*="nowplay"]');
      return el ? el.textContent.trim().substring(0, 40) : 'not found';
    }''')
    playing = page.evaluate('''() => {
      return {
        hasCoverPlaying: !!document.querySelector('.cover--playing'),
        audioState: (window.GT && GT.Player) ? GT.Player.state : 'no player',
        currentTrack: (window.GT && GT.Player && GT.Player.current) ? GT.Player.current.name : 'no current',
        queueLength: (window.GT && GT.Player && GT.Player.queue) ? GT.Player.queue.length : 0
      };
    }''')
    print(f"After click 0: nowPlaying={now_title}, playerState={playing}")

    print("\n=== STEP 3: Click track 3 (稻香) to test switch ===")
    page.locator('#trackList .trow').nth(3).click()
    page.wait_for_timeout(4000)
    page.screenshot(path='bug_step3_after_switch.png', full_page=False)

    playing2 = page.evaluate('''() => {
      return {
        currentTrack: (window.GT && GT.Player && GT.Player.current) ? GT.Player.current.name : 'no current',
        state: (window.GT && GT.Player) ? GT.Player.state : 'no player',
        audioReady: (window.GT && GT.Player && GT.Player.audio) ? GT.Player.audio.readyState : 0
      };
    }''')
    print(f"After click 3: {playing2}")

    print("\n=== STEP 4: Click track 5 (后来) rapid switch ===")
    page.locator('#trackList .trow').nth(5).click()
    page.wait_for_timeout(200)
    page.locator('#trackList .trow').nth(7).click()  # rapid switch!
    page.wait_for_timeout(4000)

    playing3 = page.evaluate('''() => {
      return {
        currentTrack: (window.GT && GT.Player && GT.Player.current) ? GT.Player.current.name : 'no current',
        state: (window.GT && GT.Player) ? GT.Player.state : 'no player',
        howlerExists: typeof Howler !== 'undefined',
        howlerGlobalId: (typeof Howler !== 'undefined') ? Howler._cache : 'unknown'
      };
    }''')
    print(f"After rapid switch: {playing3}")

    print("\n=== CONSOLE LOGS ===")
    for c in console_logs[-30:]:
        print(c)

    browser.close()
    print("\nDone! Check bug_step*.png screenshots")
