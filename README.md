# Okey – podpowiedzi do karcianki z Metin2

Strona, która na bieżąco podpowiada najlepszy ruch: co zagrać, co wyrzucić i co zrobić po dobraniu każdej karty.
Podpowiedzi liczą się w przeglądarce. Serwer wysyła pliki i zbiera anonimowe wyniki partii, więc wystarczy mu bardzo słaby sprzęt.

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

Strona nie ma logowania, więc każdy, kto zna adres, może jej używać i dopisywać partie do wspólnych statystyk.

## Aktualizacja

```sh
git pull && docker compose up -d --build
```

W wariancie z Caddy dodaj do drugiego polecenia te same dwa parametry `-f`.

## Historia i wspólne statystyki

Zakończona partia trafia do historii w przeglądarce gracza oraz, jeśli tego nie wyłączył, do wspólnych statystyk (karty, ruchy, wynik i data; bez adresu IP). Serwer odtwarza każdą partię i odrzuca te, które łamią zasady gry. Nie odróżni jednak prawdziwej partii od zmyślonej, ale poprawnej.

Gdy 300 pkt jest już nieosiągalne, strona proponuje „Zakończ i zapisz”. Przerwane partie liczą się do skrzyń z faktycznym wynikiem, a do średniej z przewidywanym wynikiem końcowym: same zebrane punkty zaniżałyby średnią, a pomijanie słabych partii by ją zawyżało.

Dane leżą w wolumenie Dockera `okey_data` i przetrwają aktualizacje. **Nie usuwaj go** (`docker compose down -v` kasuje historię). Kopia zapasowa:

```sh
docker compose cp okey:/data/games.jsonl ./games-kopia.jsonl
```

Serwer przyjmuje do 120 zmian na godzinę z jednego adresu (`GAMES_PER_HOUR`). Reverse proxy powinno przekazywać nagłówek `X-Real-IP`, inaczej limit będzie wspólny dla wszystkich.

Lista ostatnich partii pokazuje też partie innych graczy: czas i wynik, bez możliwości usunięcia.

## Jak używać

1. Kliknij na planszy pięć kart z ręki.
2. Zrób w grze to, co podpowiada strona, i kliknij duży przycisk. Punkty i zużyte karty zaznaczą się same.
3. Kliknij dobrane karty. I tak do końca partii.

Pomyłkę cofniesz przyciskiem „Cofnij” albo Ctrl+Z. Partię zaczętą wcześniej wprowadzisz, klikając zużyte karty prawym przyciskiem i wpisując punkty.

## Zegar eventu

Daty końca eventu i dropu kart są na początku pliku `site/event.js`. Przy następnym evencie zmień je i przebuduj kontener.

## Jak to liczy

- **Końcówka** (do 15 kart na ręce i w talii, z których można jeszcze coś ułożyć): silnik `engine/okey.c`, skompilowany do WebAssembly, sprawdza wszystkie możliwe dobrania i ruchy. Wynik jest dokładny.
- **Początek partii**: możliwości jest za dużo, więc układy ocenia mała sieć neuronowa (`site/model/`). Nauczyła się tego z góry na milionach symulowanych układów, a wzorcem były dokładne wyniki silnika. Strona sprawdza nią wszystkie ruchy i dobrania po nich. Szanse mogą się różnić od prawdziwych o kilka punktów procentowych.

Podpowiedź pojawia się od razu i nie zmienia się w trakcie ruchu.

Progi: 300 pkt to srebrna skrzynia, 400 pkt złota.

## Dla ciekawych

- `engine/build.sh` – przebudowa `site/okey.wasm` po zmianie silnika
- `engine/train.c` – trening sieci od zera (ok. 45 minut na tryb gry; polecenie jest na początku pliku)
- `test/compare.c` – symulowane partie: obecna wersja kontra poprzednia
- `node test/stats.mjs` – sprawdza test uczciwości na symulowanych taliach
- `test/server.mjs`, `test/history.py` – testy API i historii; dopisują partie, więc uruchamiaj je tylko na osobnej, testowej bazie (`DATA_DIR=/tmp/test PORT=8080 node server.mjs`)
- `test/browser.py URL` – test podpowiedzi w przeglądarce (Playwright); też dopisuje partię
- Fonty Grenze i Asap są na licencji OFL (`site/fonts/`)
