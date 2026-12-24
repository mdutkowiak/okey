"""Historia: pełne partie, przerwana partia, partia od środka, poprawki, usuwanie. python3 history.py URL [zrzuty] (tylko testowa baza!)"""
import sys,random,json,urllib.request
from playwright.sync_api import sync_playwright
U=sys.argv[1]; out=sys.argv[2] if len(sys.argv)>2 else None
total=lambda:json.load(urllib.request.urlopen(U+"/api/stats"))["games"]
idx=lambda c:"BRY".index(c[0])*8+int(c[1])-1
random.seed(3)
with sync_playwright() as p:
    b=p.chromium.launch(); cx=b.new_context(viewport={"width":1280,"height":900},bypass_csp=True,locale="pl-PL"); pg=cx.new_page(); errs=[]
    pg.on("pageerror",lambda e:errs.append(str(e))); pg.on("console",lambda m:m.type=="error" and errs.append(m.text)); pg.goto(U)
    cell=lambda c:pg.locator("#board button").nth(idx(c)); mine=lambda:pg.evaluate("Games.all().length")
    def deck(): d=[c+str(i) for c in "BRY" for i in range(1,9)]; random.shuffle(d); return d
    def game(limit=99,fix=False):
        d=deck(); n=0
        while True:
            while d and pg.locator("#hand .slot").count():
                c=d.pop(); 
                if fix and n==2 and d: cell(d[0]).click(); cell(d[0]).click(); fix=False   # pomyłka i poprawka
                cell(c).click()
            pg.wait_for_function("res||document.querySelector('#advice h2').textContent.startsWith('Koniec')")
            if pg.inner_text("#advice h2").startswith("Koniec") or n>=limit: return
            pg.click(".do"); n+=1
            if n==4: pg.click("#undo"); pg.wait_for_function("res"); pg.click(".do")
    t0=total(); game(fix=True); pg.wait_for_function("Games.all().every(g=>g.sent)"); assert mine()==1 and total()==t0+1; print(pg.inner_text("#advice"))
    if out: pg.screenshot(path=out+"/end.png")
    pg.reload(); pg.wait_for_timeout(600); assert mine()==1 and total()==t0+1,"podwójny zapis"
    pg.click("#new"); assert not pg.locator("#ask").is_visible()
    game(4); pg.click("#new"); assert pg.locator("#ask").is_visible()
    if out: pg.screenshot(path=out+"/ask.png")
    pg.click("#ask button[value='']"); assert pg.locator(".odds").count()==1
    pg.click("#new"); pg.click("#ask button[value=save]"); pg.wait_for_function("Games.all().length==2&&Games.all().every(g=>g.sent)"); assert mine()==2 and total()==t0+2
    game(3); pg.click("#new"); pg.click("#ask button[value=drop]"); pg.wait_for_function("S.log.length==1"); assert mine()==2
    cell("B1").click(button="right"); pg.click("#new"); assert not pg.locator("#ask").is_visible() and mine()==2
    # wyrzucenie prawym klikiem
    d=deck(); [cell(c).click() for c in d[:5]]; pg.wait_for_selector(".odds"); pg.locator("#hand .card").first.click(button="right"); assert pg.evaluate("S.log.length")==2 and not pg.evaluate("S.odd"); pg.click("#new"); pg.click("#ask button[value=drop]"); pg.wait_for_function("S.log.length==1")
    # sytuacja z rozmowy: 300 nieosiągalne -> „Zakończ i zapisz” i przewidywany wynik w średniej
    pg.wait_for_function("S.log.length==1"); n0=mine(); g0=total()
    for c in ["R8","R3","Y7","B6","Y6"]: cell(c).click()
    pg.wait_for_selector(".odds"); assert pg.locator(".giveup").count()==0
    pg.evaluate('''()=>{const X=s=>"BRY".indexOf(s[0])*8+ +s[1]-1,r=(d,m,n)=>({d:d.map(X),m:m&&m.map(X),n});
      const L=[r(["B1","B3","Y1","Y3","Y4"],["B1"],5),r(["B5"],["Y1"],1),r(["B7"],["B7"],1),r(["B8"],["B8"],1),r(["R2"],["R2"],1),r(["R4"],["B3","Y4","B5"],1),r(["R5","R6","Y8"],["R4","R5","R6"],3),r(["R8","R3","Y7"],["Y3"],3),r(["B6"],["Y8"],1),r(["Y6"],null,1)];
      const h=["R8","R3","Y7","B6","Y6"].map(X);const st=Array(24).fill(0);L.forEach(q=>q.d.forEach(x=>st[x]=2));h.forEach(x=>st[x]=1);
      S={...fresh(),st,hand:h,pts:110,log:L,slots:null};seat(S);update();}''')
    pg.wait_for_selector(".giveup"); print(pg.inner_text(".giveup").replace("\n"," "))
    if out: pg.wait_for_function("!busy"); pg.screenshot(path=out+"/giveup.png",full_page=True)
    pg.click(".giveup button"); pg.wait_for_function(f"Games.all().length=={n0+1}&&Games.all().every(g=>g.sent)"); assert total()==g0+1
    g=pg.evaluate("Games.all().at(-1)"); print("zapisane:",g["pts"],"przewidywane:",g["est"]); assert g["pts"]==110 and 110<g["est"]<=260
    pg.evaluate("Games.remove(Games.all().at(-1))"); pg.wait_for_function(f"Games.all().length=={n0}"); assert total()==g0
    # bez udostępniania
    pg.click("text=Historia"); pg.wait_for_selector("#every dl"); pg.uncheck("#share"); pg.click("text=Wróć do gry"); game(); assert mine()==3 and total()==t0+2; print("bez udostępniania:",pg.inner_text("#advice .why"))
    pg.click("text=Historia"); pg.wait_for_selector("#every dl"); pg.check("#share"); pg.reload(); pg.wait_for_selector("#every dl"); assert total()==t0+2
    pg.wait_for_function("document.querySelectorAll('#list td').length>15")
    if out: pg.screenshot(path=out+"/hist.png",full_page=True); pg.set_viewport_size({"width":390,"height":800}); pg.screenshot(path=out+"/hist-m.png",full_page=True); assert pg.evaluate("document.documentElement.scrollWidth")<=390
    F=lambda t:pg.click(f"#list .filter button:text-is('{t}')")
    who=lambda:pg.evaluate("[...document.querySelectorAll('#list td:nth-child(2)')].map(e=>e.textContent)")
    pg.wait_for_function("document.querySelectorAll('#list td').length>15"); assert who().count("Moja")==3 and "Inni" in who(),who()
    F("Inni"); assert set(who())=={"Inni"} and pg.locator("#list .rows td button").count()==0
    F("Moje"); assert who()==["Moja"]*3
    r=pg.locator("#list tr").last.locator("button"); r.click(); r.click(); pg.wait_for_function("document.querySelectorAll('#list tr').length===3");
    F("Wszystkie"); assert who().count("Moja")==2; assert total()==t0+1 and mine()==2
    pg.goto(U); pg.wait_for_timeout(500)
    print("błędy:",errs); assert not errs; print("historia ok")
