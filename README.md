# Exposure

Fitnessapp voor web, iPhone en Apple Watch: bouw je eigen programma uit blokken, log elke set en volg je voortgang. De app draait op https://exposure.klaasnicolay.nl. In de code heet hij nog "opbouw" (de Worker, de database, het Swift-pakket); dat is de oude werktitel.

## Wat erin zit

| Map | Inhoud |
| --- | --- |
| `worker/` | API op Cloudflare Workers (Hono) met een D1-database |
| `web/` | Webapp (React + Vite), ook te installeren op het beginscherm van je iPhone |
| `shared/` | Types en rekenregels die API en webapp delen |
| `apple/` | iPhone-app en Watch-app (SwiftUI), zie `apple/README.md` |

Eén Worker serveert zowel de API (`/api/*`) als de webapp. Alle apparaten praten met dezelfde API; zo blijft alles gelijk.

## Lokaal draaien

```bash
npm install
```

```bash
npm run dev
```

Open daarna http://localhost:8787. De lokale database staat in `.wrangler/` en wordt bij de eerste aanvraag vanzelf aangemaakt.

Tijdens het werken aan de webapp is `npm run dev:web` handiger (Vite met live herladen, op poort 5173); laat `npx wrangler dev` er dan naast draaien voor de API.

## Controleren

```bash
npm test
```

```bash
npm run typecheck
```

De tests draaien de API tegen een lege lokale D1-database.

## Live zetten op Cloudflare

```bash
npm run deploy
```

Wrangler vraagt de eerste keer om in te loggen. De D1-database van de live app staat in `wrangler.jsonc`; haal `database_name` en `database_id` daar weg als je een eigen kopie wilt, dan maakt Wrangler er zelf een aan. Het schema hoeft niet apart te worden uitgerold: de Worker werkt de database bij op de eerste aanvraag (`worker/src/db/schema.ts`).

Liever automatisch bij elke push? Koppel de repository aan een Worker in het Cloudflare-dashboard (Workers Builds), met `npm run build` als build-commando en `npx wrangler deploy` als deploy-commando.

Let op bij het gratis Workers-abonnement: dat staat 10 ms rekentijd per aanvraag toe, en het hashen van een wachtwoord bij inloggen en registreren zit daar rond of boven. Cloudflare laat incidentele uitschieters toe, maar krijg je bij inloggen "Worker exceeded resource limits", dan is Workers Paid nodig. Dit is nog niet op een echt account getest.

## Hoe het werkt

- **Programma bouwen.** Een programma bevat trainingen; een training bestaat uit blokken (warming-up, skill, kracht, conditie, finisher, mobiliteit) met oefeningen en per oefening sets met herhalingen, gewicht of tijd. Een blok kan een tijd in minuten krijgen; in de logger start je daar een klok voor. Er zijn 144 ingebouwde oefeningen in barbell, gymnastics, bodyweight en mobiliteit; eigen oefeningen voeg je toe vanuit de kiezer.
- **Coach.** Geen zin om te bouwen? Jij kiest je weekritme en hoe lang elk blok duurt; de Coach vult de blokken acht weken lang in. Zie hieronder.
- **Loggen.** Een lopende training staat in de browser tot je hem afrondt; herladen of de app sluiten kost je niets. Alleen afgevinkte sets worden opgeslagen. De Watch-app logt dezelfde trainingen en stuurt hartslag en calorieën uit Apple Health mee.
- **Voortgang.** Bij het opslaan vergelijkt de API elke oefening met alles wat je eerder deed en markeert PR's (zwaarste set, geschatte 1RM volgens Epley, meeste herhalingen, langste tijd). De eerste keer dat je een oefening logt telt niet als PR.
- **Vrienden.** Iedereen met een account kan je volgen. Volgers zien alleen trainingen die je deelt; dat stel je per training in, met een standaard in je instellingen.

## De Coach

De Coach werkt met vaste regels, zonder taalmodel: dezelfde antwoorden geven hetzelfde programma, en het kost niets per gebruiker. De regels staan in `shared/coach.ts`, de API in `worker/src/routes/coach.ts`.

- **Starten.** Een nieuw account komt na het aanmaken bij een welkomstscherm en loopt daarna in zes stappen door doel, materiaal, week, sessies en voorkeuren. Via "Opnieuw beginnen" (menu van de Coach, of `/coach?nieuw`) doe je dat nog eens: het lopende programma wordt vervangen en begint bij week 1, naar keuze op het niveau dat je had opgebouwd.
- **Jouw week.** Per weekdag kies je wat je doet: kracht met barbell, kracht met bodyweight, mobiliteit, conditie of rust. Barbell- en bodyweightdagen vullen elkaar aan: wat de ene dag de nadruk krijgt, komt de andere dag als tweede.
- **Tijdblokken.** Elke soort sessie heeft een eigen opbouw in minuten per blok, in stappen van vijf (standaard 5 warming-up, 15 skill, 25 kracht; mobiliteit en conditie 5 + 20). De Coach vult een blok tot de tijd op is.
- **Warming-up als flow.** Geen vaste oefeningen met sets, maar een handvol bewegingen van 45 seconden om vrij doorheen te bewegen: yoga-achtig (cat-cow, downward dog, world's greatest stretch) en animal movement (bear crawl, crab walk, ape walk, lizard crawl). Afvinken hoeft niet.
- **Skill.** Kies handstand of L-sit, of laat de Coach kiezen. Elke skill heeft een eigen ladder (handstand: pike hold → wall walk → chest-to-wall → shoulder taps → kick-up → vrijstaand → lopen) met een voorbereiding, een opbouwoefening en een ondersteunende oefening eromheen.
- **Voorkeuren.** Hooguit twee spiergroepen met extra aandacht (een set erbij, en voorrang als de tijd krap is), favoriete oefeningen (die kiest de Coach eerder) en oefeningen die je niet wilt of kunt doen (die slaat hij over).
- **Verschuiven.** Een training schuif je per week naar een andere dag; je vaste ritme verandert daar niet van.
- **Gewone trainingen.** De Coach zet zijn trainingen als gewone trainingen in een eigen programma ("Coach · …"). Je kunt ze dus bewerken, en ze staan vanzelf op de Watch. Elke week maakt de Coach de trainingen van die week; de vorige verdwijnen, wat je gelogd hebt blijft.
- **Acht weken.** Instap, twee weken opbouw, een herstelweek, drie weken intensiteit en een testweek. In de testweek doe je per oefening één set, zoveel als je kunt.
- **Ladders.** Per beweging (duwen, trekken, benen, heupen, core) is er een ladder van makkelijk naar zwaar, bv. incline push-up → knee push-up → push-up → diamond push-up. Je klimt eerst in herhalingen, daarna naar de volgende variant. Met een barbell rekent de Coach het gewicht uit je geschatte 1RM uit het logboek.
- **Feedback.** Na een training zeg je "te licht", "goed" of "te zwaar". Bij het afsluiten van de week kijkt de Coach daarnaar en naar wat je werkelijk hebt gelogd: te licht en alles gehaald is twee stappen omhoog, goed en alles gehaald één, te zwaar één terug.
- **Aanpassen.** Per training: korter, zonder materiaal, of een oefening wisselen voor een variant. Aanpassen maakt die training opnieuw; wat je er zelf aan had veranderd vervalt dan.

Een week sluit je zelf af ("Door naar week 3"); de Coach schuift niet vanzelf door op de kalender. Open trainingen vervallen dan.

## Inloggen en beveiliging

- Wachtwoorden worden gehasht met PBKDF2-SHA256 (100.000 rondes, het maximum op Workers).
- De webapp gebruikt een HttpOnly-cookie; de iPhone- en Watch-app een eigen Bearer-token. In de database staan alleen hashes van tokens.
- Wijzigingen met een cookie worden alleen geaccepteerd vanaf de eigen site.

## Wachtwoord vergeten

De app verstuurt nog geen mail, dus een herstellink maak je zelf aan en stuur je door:

```bash
npm run reset-link -- naam@voorbeeld.nl
```

De link is een uur geldig en werkt één keer. Wie hem opent kiest een nieuw wachtwoord en is daarna op alle andere apparaten uitgelogd.

## Nog niet in deze versie

- Zelf een herstellink aanvragen per mail, en je e-mailadres bevestigen (er wordt geen mail verstuurd).
- Een limiet op inlogpogingen. Zet daarvoor een rate-limiting-regel op `/api/auth/*` in Cloudflare voordat je de app breed deelt.
- Volgverzoeken goedkeuren, meldingen, en trainingen bewerken nadat ze zijn opgeslagen.
- Een lopende training op het ene apparaat voortzetten op het andere.
- De Coach in de Watch-app zelf: de trainingen staan er wel, maar "hoe zwaar was het" geef je in de web- of iPhone-app.
- Uitlegvideo's bij oefeningen.
- Een eigen meting per skill (bv. je langste handstand), een weekdosis per beweging, en een dagelijkse check-in voor herstel, cyclus en blessures. De Coach kent nu alleen "niet doen" per oefening.
- De tijdblokken en de klok in de Watch-app; daar zie je de oefeningen, zonder minuten per blok.
