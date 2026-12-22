# Okey – podpowiedzi do karcianki z Metin2

Strona, która na bieżąco podpowiada najlepszy ruch: co zagrać, co wyrzucić i co zrobić po dobraniu każdej karty.
Wszystko liczy się w przeglądarce, więc serwer tylko wysyła pliki i wystarczy mu bardzo słaby sprzęt.

## Uruchomienie na mini PC

Potrzebny jest Docker z wtyczką Compose.

```sh
git clone https://github.com/mdutkowiak/okey.git
cd okey
docker compose up -d --build
```

Strona działa pod `http://ADRES-MINI-PC:8085`. Inny port: `OKEY_PORT=9000 docker compose up -d`.

## Domena okey.daqu.eu

1. W DNS domeny `daqu.eu` dodaj rekord `A` o nazwie `okey`, wskazujący na publiczny adres IP mini PC (albo `CNAME`, jeśli używasz DDNS).
2. Wybierz jeden wariant:

**Masz już reverse proxy** (Nginx Proxy Manager, Traefik, Caddy, Cloudflare Tunnel…):
dodaj w nim host `okey.daqu.eu` kierujący na `http://ADRES-MINI-PC:8085` i włącz certyfikat SSL.
Gdy proxy samo działa w Dockerze, `localhost` oznacza w nim jego własny kontener, więc podaj adres IP mini PC.

**Nie masz reverse proxy**: przekieruj na routerze porty 80 i 443 na mini PC i uruchom wersję z Caddy, który sam załatwi HTTPS:

```sh
docker compose -f docker-compose.yml -f docker-compose.https.yml up -d --build
```

Strona nie ma logowania. Każdy, kto zna adres, może jej używać, ale nie ma na niej żadnych danych: stan partii zapisuje się tylko w przeglądarce.

## Aktualizacja

```sh
git pull && docker compose up -d --build
```

W wariancie z Caddy dodaj do drugiego polecenia te same dwa parametry `-f`.

## Jak używać

1. Kliknij na planszy pięć kart z ręki.
2. Zrób w grze to, co podpowiada strona, i kliknij duży przycisk. Punkty i zużyte karty zaznaczą się same.
3. Kliknij dobrane karty. I tak do końca partii.

Pomyłkę cofniesz przyciskiem „Cofnij” albo Ctrl+Z. Partię zaczętą wcześniej wprowadzisz, klikając zużyte karty prawym przyciskiem i wpisując punkty.

## Jak to liczy

Silnik (`engine/okey.c`, skompilowany do WebAssembly) sprawdza wszystkie możliwe dalsze dobrania i ruchy.

- Gdy na ręce i w talii jest razem do 16 kart, wynik jest dokładny.
- Wcześniej pomija najmniej przydatne karty z talii. Szanse są wtedy trochę zaniżone, a sam ruch może czasem nie być idealny. Na komputerze strona po pierwszym wyniku dolicza w tle wariant z 17 kartami.

Progi: 300 pkt to srebrna skrzynia, 400 pkt złota.

## Dla ciekawych

- `engine/build.sh` – przebudowa `site/okey.wasm` po zmianie silnika
- `test/native.c` – `gcc -O3 -o /tmp/okey test/native.c && /tmp/okey 0 16`
- `test/browser.py URL` – test w przeglądarce (Playwright)
- Fonty Grenze i Asap są na licencji OFL (`site/fonts/`)
