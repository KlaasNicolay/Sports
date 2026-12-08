# Exposure voor iPhone en Apple Watch

De Apple-kant van Exposure (in de code nog "Opbouw"). Alles praat met dezelfde API als de webapp (`worker/`).

| Map | Wat |
| --- | --- |
| `OpbouwKit/` | Swift-package met wat beide apps delen: modellen (volgen `shared/types.ts`), `APIClient`, `WorkoutPlan`/`WorkoutRun`/`SessionBuilder`, de uploadwachtrij en de Keychain-opslag. Alleen Foundation, met XCTest-tests. |
| `iOS/` | De iPhone-app: een dunne schil. De webapp draait in een `WKWebView`; native doet Apple Health, het token en de koppeling met de Watch. |
| `Watch/` | De Watch-app, volledig SwiftUI: trainingen kiezen, starten als workout in Apple Health, sets loggen, uploaden. |
| `Common/` | Code die in beide app-targets zit (`AppConfig`). |
| `project.yml`, `Config.xcconfig` | XcodeGen-project en de instellingen die je zelf invult. |

## Bouwen

Je hebt een Mac met Xcode 15 of nieuwer nodig.

1. Installeer XcodeGen:

   ```bash
   brew install xcodegen
   ```

2. Vul `Config.xcconfig` in:
   - `OPBOUW_HOST`: de host van je gedeployde Worker, zonder `https://` (bv. `opbouw.jouwnaam.workers.dev`). Hieruit wordt de Info.plist-sleutel `OpbouwBaseURL` gemaakt.
   - `DEVELOPMENT_TEAM`: je Team-ID, of laat leeg en kies het team in Xcode.
   - `OPBOUW_BUNDLE_ID`: alleen aanpassen als `app.opbouw.ios` bij jouw team niet beschikbaar is.

3. Maak het project en open het:

   ```bash
   cd apple
   ```

   ```bash
   xcodegen
   ```

   ```bash
   open Opbouw.xcodeproj
   ```

4. Kies het schema **Opbouw**, je iPhone als doel en druk op Run. De Watch-app zit in de iPhone-app en wordt meegeïnstalleerd; je kunt ook het schema **OpbouwWatch** rechtstreeks op de Watch draaien.
5. Log in op de iPhone. De Watch krijgt het token vanzelf en toont je trainingen.

De tests van het package draaien zonder Xcode-project:

```bash
cd apple/OpbouwKit
```

```bash
swift test
```

`xcodegen` schrijft `iOS/Info.plist`, `Watch/Info.plist` en de `.entitlements`-bestanden uit `project.yml`; pas ze daar aan, niet in de gegenereerde bestanden.

## Hoe het werkt

**iPhone.** Bij het laden zet de schil `window.opbouwNative = { platform: "ios", hasToken, userId }`. De webapp stuurt berichten via `window.webkit.messageHandlers.opbouw.postMessage(...)`:

- `{ type: "token", token, userId }`: bewaren in de Keychain en doorsturen naar de Watch.
- `{ type: "logout" }`: token wissen en de Watch ontkoppelen.
- `{ type: "sessionSaved", id, startedAt, endedAt }`: hartslag (gemiddeld, max) en actieve energie over dat tijdvak uit Apple Health lezen en met `PATCH /api/sessions/:id` bij de training zetten. Metingen van de Watch komen soms later op de iPhone aan, dus dit wordt na 45 seconden en na 2,5 minuut nog eens geprobeerd. Daarna krijgt de webapp het event `opbouw-native` met `detail: { type: "sessionUpdated", id }`.

**Watch.** Krijgt token en serveradres van de iPhone via WatchConnectivity (`applicationContext`) en praat daarna zelf met de API. Trainingen en oefeningen worden op de Watch bewaard, zodat de lijst ook zonder verbinding werkt. Een training loopt als `HKWorkoutSession` (krachttraining, binnen) met live hartslag, calorieën en tijd. Na het afronden staat hij in Apple Health en gaat hij met `PUT /api/sessions/<uuid>` naar de server. Lukt dat niet, dan blijft hij in een wachtrij op de Watch en wordt hij bij de volgende keer openen opnieuw verstuurd; omdat het id vastligt geeft dat geen dubbele trainingen.

## Wat is gecontroleerd

Deze code is geschreven in een omgeving zonder Xcode en zonder Swift-compiler, en is dus **nog niet gecompileerd**.

- Wel: alle Swift-bestanden zijn met een losse parser (tree-sitter) op syntax gecontroleerd, en `project.yml` is geldige YAML.
- Niet: typecontrole, `swift test`, `xcodegen`, bouwen in Xcode, draaien op een toestel.

Reken dus op een ronde compileerfouten oplossen bij de eerste build. Begin met `swift test` in `OpbouwKit`: dat package gebruikt geen Apple-frameworks en laat zien of de basis klopt.

Punten om op een Mac als eerste na te lopen:

1. **XcodeGen en de Watch-app.** De Watch-app is een enkel target (`WKApplication`, zonder extensie). Controleer na `xcodegen` dat hij onder *Embed Watch Content* in de iPhone-app zit; zo niet, voeg hem daar in Xcode toe.
2. **Isolatie (`@MainActor`).** Het project staat op Swift 5-taalmodus. `Watch/WorkoutManager.swift` volgt Apple's voorbeeld (delegates buiten de main actor, updates via `DispatchQueue.main.async`); `AppModel` en `NativeBridge` zijn `@MainActor`. Hier verwacht ik de meeste meldingen.
3. **HealthKit op de Watch.** Het afronden (`endCollection` en daarna `finishWorkout`) en het pauzeren zijn alleen op een echte Watch te testen; de simulator geeft geen hartslag.
4. **WatchConnectivity.** Het doorgeven van het token werkt alleen tussen een gekoppelde iPhone en Watch, niet betrouwbaar tussen simulators.
5. **Stepper op watchOS.** Het logscherm gebruikt `Stepper` voor herhalingen, gewicht (stappen van 2,5 kg) en tijd; kijk of de bediening met de Digital Crown prettig genoeg is.

## Nog niet in deze versie

- Geen app-icoon en geen complicatie.
- Een training die door een crash wordt onderbroken wordt niet hersteld.
- De schil laadt alleen `https`; lokaal testen tegen `wrangler dev` vraagt een uitzondering in App Transport Security.
- De wachtrij op de Watch weet niet van welk account een training is. Log je op de iPhone met een ander account in terwijl er nog uploads wachten, dan komen die bij het nieuwe account terecht.
