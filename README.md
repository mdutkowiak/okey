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

- **Końcówka** (do 15 kart na ręce i w talii, z których można jeszcze coś ułożyć): silnik `engine/okey.c`, skompilowany do WebAssembly, sprawdza wszystkie możliwe dobrania i ruchy. Wynik jest dokładny.
- **Początek partii**: możliwości jest za dużo, więc układy ocenia mała sieć neuronowa (`site/model/`). Nauczyła się tego z góry na milionach symulowanych układów, a wzorcem były dokładne wyniki silnika. Strona sprawdza nią wszystkie ruchy i dobrania po nich. Szanse mogą się różnić od prawdziwych o kilka punktów procentowych.

Podpowiedź pojawia się od razu i nie zmienia się w trakcie ruchu.

Progi: 300 pkt to srebrna skrzynia, 400 pkt złota.

## Dla ciekawych

- `engine/build.sh` – przebudowa `site/okey.wasm` po zmianie silnika
- `engine/train.c` – trening sieci od zera (ok. 45 minut na tryb gry; polecenie jest na początku pliku)
- `test/compare.c` – symulowane partie: obecna wersja kontra poprzednia
- `test/browser.py URL` – test w przeglądarce (Playwright)
- Fonty Grenze i Asap są na licencji OFL (`site/fonts/`)
