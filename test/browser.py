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
        pg.wait_for_function("!busy",timeout=90000); t2=time.time()-t; last=pg.inner_text("#advice h2"); assert first==last,"podpowiedź się zmieniła"
        print(f"{n}: podpowiedź {t1:.2f}s, komplet {t2:.1f}s | {last} |",pg.inner_text(".odds").replace("\n"," "),"|",pg.inner_text(".status"),flush=True)
        if out: pg.screenshot(path=f"{out}/{n}.png",full_page=True)
    if out:
        pg.set_viewport_size({"width":390,"height":800}); pg.screenshot(path=out+"/m.png",full_page=True)
    # karty nie zmieniają miejsca: wyrzucenie środkowej, zagranie układu, odświeżenie, cofnięcie
    pg.set_viewport_size({"width":1280,"height":900}); pg.click("#new"); cell=lambda c:pg.locator("#board button").nth(idx(c))
    hand=lambda:pg.evaluate("[...document.querySelector('#hand').children].map(e=>e.className.includes('slot')?'-':'BRY'[+e.className.match(/c([0-2])/)[1]]+e.textContent).join(' ')")
    for c in cards("B4Y1B2R8B5"): cell(c).click()
    pg.locator("#hand .card").nth(1).click(button="right"); assert hand()=="B4 - B2 R8 B5",hand()
    cell("Y7").click(); assert hand()=="B4 Y7 B2 R8 B5",hand()
    pg.locator("#hand .card").nth(2).click(button="right"); cell("R6").click(); assert hand()=="B4 Y7 R6 R8 B5",hand()
    pg.wait_for_selector(".do"); pg.evaluate("play({cards:[13,22,15],gain:60})"); assert hand()=="B4 - - - B5",hand()
    if out: pg.screenshot(path=out+"/slots.png")
    pg.reload(); assert hand()=="B4 - - - B5",hand()
    for c in cards("B1R4Y3"): cell(c).click()
    assert hand()=="B4 B1 R4 Y3 B5",hand(); pg.click("#undo"); assert hand()=="B4 B1 R4 - B5",hand()
    print("miejsca kart ok"); pg.click("#new"); pg.click("#ask button[value=drop]"); pg.wait_for_function("S.log.length==1")
    # pełna partia: losowe karty, zawsze według podpowiedzi
    import random; random.seed(7); pg.click("#new"); deck=[c+str(i) for c in "BRY" for i in range(1,9)]; random.shuffle(deck)
    for _ in range(60):
        while deck and pg.locator("#hand .slot").count(): pg.locator("#board button").nth(idx(deck.pop())).click()
        pg.wait_for_function("res||document.querySelector('#advice h2').textContent.startsWith('Koniec')")
        if pg.inner_text("#advice h2").startswith("Koniec"): break
        pg.click(".do")
    print(pg.inner_text("#advice h2"),pg.inner_text("#advice .why")); print("błędy:",errs); assert not errs
