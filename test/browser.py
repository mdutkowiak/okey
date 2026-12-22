"""Rozgrywa w przeglądarce partie z ustalonymi kartami. Użycie: python3 browser.py http://localhost:8085 [katalog-na-zrzuty]"""
import sys,time
from playwright.sync_api import sync_playwright
url=sys.argv[1]; out=sys.argv[2] if len(sys.argv)>2 else None
idx=lambda s:"BRY".index(s[0])*8+int(s[1])-1
def cards(s): return [s[i:i+2] for i in range(0,len(s),2)]
CASES=[("start","B4Y1B2R8B5","",0),("g2","B4Y7R6R8B5","B2Y1Y2",0),("g2b","B4B1R4Y3B5","B2Y1Y2R6R8Y7",60),
 ("g3","R5B7Y8R6R7","B1Y1Y2",0),("g3b","B6B7Y8Y3Y5","B1Y1Y2R5R6R7",90),("g3c","Y4Y6B2Y3Y5","B1Y1Y2R5R6R7B6B7Y8",150),("g3d","B8Y6B2B3B5","B1Y1Y2R5R6R7B6B7Y8Y3Y4Y5",220)]
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={"width":1280,"height":900},bypass_csp=True); errs=[]
    pg.on("pageerror",lambda e:errs.append(str(e))); pg.on("console",lambda m:m.type=="error" and errs.append(m.text))
    pg.goto(url); pg.wait_for_timeout(500)
    if out: pg.screenshot(path=out+"/0.png",full_page=True)
    for n,h,g,pts in CASES:
        pg.click("#new"); cell=lambda c:pg.locator("#board button").nth(idx(c))
        for c in cards(g): cell(c).click(button="right")
        if pts: pg.fill("#pts",str(pts)); pg.keyboard.press("Tab")
        t=time.time()
        for c in cards(h): cell(c).click()
        pg.wait_for_selector(".odds",timeout=60000); t1=time.time()-t; first=pg.inner_text("#advice h2")
        pg.wait_for_function("!busy.quick",timeout=90000); t2=time.time()-t; q=pg.inner_text("#advice h2")
        pg.wait_for_function("!busy.quick&&!busy.deep",timeout=200000); t3=time.time()-t
        print(f"{n}: {t1:.1f}s {first} | {t2:.1f}s {q} | {t3:.1f}s {pg.inner_text('#advice h2')} |",pg.inner_text(".odds").replace("\n"," "),"|",pg.inner_text(".status"),flush=True)
        if out: pg.screenshot(path=f"{out}/{n}.png",full_page=True)
    if out:
        pg.set_viewport_size({"width":390,"height":800}); pg.screenshot(path=out+"/m.png",full_page=True)
    # pełna partia: losowe karty, zawsze według podpowiedzi
    import random; random.seed(7); pg.click("#new"); deck=[c+str(i) for c in "BRY" for i in range(1,9)]; random.shuffle(deck)
    for _ in range(60):
        while deck and pg.locator("#hand .slot").count(): pg.locator("#board button").nth(idx(deck.pop())).click()
        pg.wait_for_function("res||document.querySelector('#advice h2').textContent.startsWith('Koniec')")
        if pg.inner_text("#advice h2").startswith("Koniec"): break
        pg.click(".do")
    print(pg.inner_text("#advice h2"),pg.inner_text("#advice .why")); print("błędy:",errs); assert not errs
