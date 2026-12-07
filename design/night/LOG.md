# Natlog 2026-12-08

Skrevet til dig om morgenen. Kort og uden teknik. Alt ligger på grenen `night/2026-12-08`, intet er på den rigtige side.

## Kig på det her først

1. **Settings → Import from Spotify**: hent din data hos Spotify (Konto → Privatliv → "Download your data") og giv NOIR zip-filen. Likede sange, playlister, gemte album, fulgte kunstnere og hele lyttehistorikken kommer med (afsnit 5).
2. **Library → Your sound**: nederst **Your year** (hver dag i året som en prik, hold musen over), og Replay-kortet er nu **2026** i fem kort (afsnit 9 og 14).
3. **Søg "mas signaler"** eller med stavefejl/uden æ/ø/å ("hvil i bass"): sangen står øverst som Top result. Tom søgning viser nu **Recent searches** (afsnit 1 og 8).
4. **Åbn Mas**: nederst Appears on, Worked with og **You and Mas** (dine uger med kunstneren som trykte prikker). Ingen gættede lande/tags (afsnit 2, 7, 10).
5. **Åbn et album**: spilletid, tid pr. sang, dato og pladeselskab nederst, kunstnernavnet kan trykkes, og "More by …" (afsnit 6).

## Droppet

- **Sove-timer**: Spotify og Apple Music har den kun på telefonen, ikke på computeren, og telefon er uden for rammen. Ikke bygget.
- **Direkte Spotify-forbindelse (login)**: kræver en registreret Spotify-app og er låst til 25 brugere; eksport-zip'en giver mere (hele historikken). Kun beskrevet i `design/night/spotify-import.md`.

## Vigtigt at vide om natten

- Skyen, jeg arbejder i, kan **ikke** nå YouTube/Piped, Deezer eller Apple. Jeg har derfor testet med optagede/falske svar i en rigtig browser (headless), ikke mod de rigtige tjenester. Det, der afhænger af hvad tjenesterne faktisk svarer, skal du prøve selv.
- Den fulde `npm run build` henter hitlister fra Apple først og kan ikke køre herfra. Jeg har kørt selve byggetrinnet (`vite build`) og typetjek hver gang.

---

## 1. Søgning: stavefejl, æ/ø/å og "Top result"

**Hvem gør det bedst:** Spotify (et tydeligt topresultat; finder sangen når du skriver kunstner + titel) og YouTube Music (tilgiver stavefejl).
**Hvad NOIR manglede:**
- Rækkefølgen talte bare ord. "troje" matchede ikke "trøje", og én stavefejl betød ingen match.
- Ord blev fundet *inde i* andre ord: "live" i "Oliver" og "Alive", "cover" i "Discover". Så blev fx Oliver Tree skubbet ned eller helt væk, og der kom intet kunstnerkort for "oliver tree".
- Kunstnerkortet krævede præcis stavning, så "hvil i bass" gav intet kort.
- Når du søgte "kunstner + sang", stod kunstneren øverst, ikke sangen.
- Samme søgning to gange spurgte nettet igen.

**Hvad jeg lavede:**
- Ny matchning, der ser bort fra store/små bogstaver, accenter og æ/ø/å, og tilgiver én stavefejl i ord på 4+ bogstaver (to i lange ord). Korte ord skal stemme præcist, så "mas" aldrig bliver til "Max" eller "Mass".
- Resultaterne sorteres efter hvor meget af søgningen kunstner + titel dækker. Officiel lyd før video, live, cover, remix og lyrics-videoer, medmindre du selv skriver fx "live".
- Når søgningen nævner både kunstneren og en af deres sange, står sangen øverst som **Top result**.
- Album vises kun, hvis søgningen faktisk nævner dem (før kom tilfældige album med).
- Kunstnernavne i søgerækkerne vises rent ("Mas", ikke "Mas - Topic").
- Søgninger huskes i 5 minutter, og samme søgning sendes kun én gang ad gangen.

**Tjekket:** 9 automatiske tests (bl.a. "trim gucci troje", "noah carter brune ojne", "mas signalr", "oliver tree", "kundo 24 live"). I browseren med falske svar: "mas signaler" → Top result Signaler, så Mas, så sange, album "Signaler"; "hvil i bass" → kort for Hvil i bas; "oliver tree" → kort + sange.
**Ikke tjekket:** om YouTube selv retter stavefejl i sine svar (det plejer den).

## 2. Kunstnersider: intet gættet ud fra navnet, "Worked with"

**Hvem gør det bedst:** Spotify (Popular, "Fans also like", "Appears on") og Tidal (krediteringer: hvem har lavet hvad med hvem).
**Hvad NOIR manglede:**
- Land, tags og beskrivelse kom fra en navnesøgning på MusicBrainz, og et id fra Last.fm blev også slået op på navnet. Navnebrødre kunne derfor give en forkert linje i toppen.
- "Fans also like" faldt tilbage til Last.fm på navn, når Deezer havde under 3 forslag, og ramte så en navnebrors naboer.
- Hos Michael Williams kunne en navnebrors hit ("Right Here Waiting") stå i Popular.
- Små danske kunstnere havde en tynd side.

**Hvad jeg lavede:**
- Navnesøgningerne er væk. Land/tags vises kun, når de kommer fra kunstnerens egne udgivelser (genren). Gamle gemte gæt bliver ryddet, når appen starter.
- "Fans also like" bruger kun Deezers egne forslag, når vi kender kunstneren.
- Popular fjerner sange, der ligger på udgivelser, som tjekket allerede har afvist som en navnebrors (features hos andre kunstnere bliver).
- Ny række **Worked with**: de kunstnere, der står krediteret på kunstnerens egne sange (fx Mas → Thor Farlov · 2 songs together, KESI, Lord Siva). Et tryk åbner kunstneren, og den fælles sang bruges som bevis, så det er den rigtige. Play-knappen på billedet spiller den fælles sang.

**Tjekket:** test med en kopi af Michael Williams' blandede Deezer-side: "Right Here Waiting" er væk, features bliver. I browseren med falske svar: Mas-siden viser Popular, Latest release, Discography og Worked with.
**Ikke tjekket:** mod de rigtige Deezer-data (blokeret herfra). Prøv Michael Williams og en lille kunstner.

## 3. Hastighed

**Hvem gør det bedst:** Spotify. En kunstner fra søgning åbner næsten med det samme, og en sang starter i samme øjeblik du trykker.
**Målt** (med kunstige forsinkelser, så det ligner rigtigt net: Deezer 250 ms, Apple 300 ms, YouTube-søgning 500 ms pr. kald):

| Hvad | Før | Efter |
|---|---|---|
| Klik på kunstner i søgning → Popular på skærmen | 1,66 s | 0,21 s |
| Kunstnerens identitet klar efter søgeresultater | ~1,4 s | ~0,5 s |
| Klik på en sang fra kunstnersiden → afspilning kan starte | 0,6–1 s ekstra opslag | intet ekstra, hvis musen har hvilet på den |
| Fra du stopper med at skrive → søgning sendes | 0,32 s | 0,25 s |

**Hvad jeg lavede:**
- Søgepaletten henter kunstneren i baggrunden, så snart kortet står der. Når du klikker, ligger siden klar.
- Samme spørgsmål til Deezer sendes kun én gang (før blev samme kunstner slået op 3–4 gange ved hver åbning).
- Opslag, der ikke afhænger af hinanden, kører nu samtidig i stedet for i kø.
- Når musen hviler 0,15 s på en sang uden video, finder appen den på YouTube i forvejen. Den markerede række i søgningen (den Enter spiller) bliver også gjort klar.

**Tjekket:** i browseren med forsinkede falske svar, tal i tabellen. **Ikke tjekket:** rigtige netværkstider og selve afspilningen (YouTube kan ikke nås herfra).

## 4. Fuld gennemgang (audit) og de første rettelser

Hele gennemgangen står i `design/audit/AUDIT_2026-12-08.md` (på engelsk, med hvem der gør det bedst). Jeg byggede en lille falsk musikverden (12 kunstnere, hitlister, covers, en falsk YouTube-afspiller og et bibliotek med 3 ugers lytning), så jeg kunne klikke mig gennem alle skærme herfra.

**Rettet i denne omgang:**
- **Søgning uden resultater** sagde "Search didn't go through · Retry", som om nettet var nede, og først efter flere sekunder. Nu: "No results for …" på ca. 1 sekund.
- **Gendannet backup på en ny computer**: startsiden havde ingen "Continue" eller "Jump back in", selvom hele historikken kom med. Nu fyldes "senest spillet" fra historikken.
- **Afspillerbjælken** klippede titler for tidligt ved almindelig skærmbredde ("JORDEN KALD…"). Sangen har nu mere plads; knapperne står stadig præcis i midten.

**Fundet, ikke rettet endnu:** en advarsel om en løkke i appen, som jeg kun så én gang; Apple-tjekket ved søgning kan bruge for mange kald; søgning spørger tre tjenester, hvor kun én svarer; to venstrekanter på Settings.

**Rettet bagefter:**
- Apple tillader ca. 20 opslag i minuttet. Appen holder sig nu under 18; over grænsen bruges Deezer i stedet, så mange søgninger i træk aldrig låser kunstnersiderne.
- Søgningen spørger nu kun den YouTube-tjeneste, der svarede sidst (før blev alle tre spurgt hver gang, selvom kun én virker).
- Settings: overskrift og indhold står nu på samme venstrekant.

---

## Anden bølge (fortsat samme nat)

## 5. Import fra Spotify

**Hvem gør det bedst:** Apple Music og Tidal har "flyt dit bibliotek" via betalte tredjeparter (SongShift, TuneMyMusic). Ingen af dem tager din *lyttehistorik* med.
**Hvad NOIR manglede:** en ny bruger startede helt tomt, selvom de har år af musik hos Spotify.

**Hvad jeg lavede:**
- Settings → Library → **Import from Spotify**. Du giver den zip-filen, Spotify sender dig ("Download your data"). Alt læses i din browser, intet sendes nogen steder hen, og der skal ingen nøgler eller server til.
- Likede sange → Favorites (i Spotifys rækkefølge; sange du allerede har, kommer ikke to gange). Playlister med deres sange. Fulgte kunstnere. Lyttehistorikken → statistik, Your sound, Replay, mixes og "Jump back in" på Home.
- Den lange historik ("Extended streaming history") virker også. Lyt under 5 sekunder springes over, under 30 sekunder tæller som et skip (som hos Spotify).
- Covers hentes bagefter i baggrunden. Sangene findes på YouTube første gang du spiller dem.
- Samme fil to gange tilføjer intet.
- En plan for at forbinde direkte til Spotify og for konti/synkronisering står i `design/night/spotify-import.md`. Kort: direkte forbindelse kræver en Spotify-app og er låst til 25 brugere, så eksporten er den rigtige vej.

**Tjekket:** 4 automatiske tests (bl.a. en rigtig zip-fil). I browseren på en tom "ny computer": zip valgt i Settings → "Imported 6 songs, 1 playlist, 2 artists, 240 plays", Home får "Continue" og "Jump back in", Favorites får covers, Your sound viser ugen, og en importeret sang spiller.
**Ikke tjekket:** en ægte Spotify-zip (jeg har bygget en efter Spotifys kendte format). Gemte album kommer ikke med endnu (Spotify giver kun navnet).

*Rettet bagefter:* en sang du har hørt både på Spotify og i NOIR talte som to sange i Top tracks. Nu er det én sang (test tilføjet).

*Tilføjet bagefter:* gemte album kommer nu også med. Spotify giver kun navnet, så hvert album slås op på Deezer i baggrunden og gemmes kun, når både kunstner og titel passer ("(Deluxe Edition)" o.l. ignoreres). Et album der ikke findes, springes over i stedet for at gætte. Testet med falske data: "Mas LP" og "Kundo LP (Deluxe Edition)" gemt, et ukendt album droppet.

## 6. Albumsider

**Hvem gør det bedst:** Apple Music. Albummet slutter med dato og pladeselskab, og under det "More by" kunstneren. Spotify gør det samme.
**Hvad NOIR manglede:** albumsiden stoppede ved sidste sang. Ingen spilletid, kun årstal, og åbnede du albummet fra søgning, kunne du ikke komme videre til kunstneren.

**Hvad jeg lavede:**
- Toppen siger nu "3 songs, 9 min", og hver sang viser sin længde.
- Kunstnernavnet i toppen kan trykkes og åbner kunstneren (bevist af albummets egne sange, ikke navnet). Kom du fra kunstnersiden, går den bare tilbage.
- Stille linje nederst: fuld udgivelsesdato og pladeselskab (℗).
- Ny række **More by …** med kunstnerens andre udgivelser. Tryk åbner, play-knappen spiller.
- Det koster ingen ekstra kald: oplysningerne kommer fra samme svar som sanglisten.

**Tjekket:** i browseren med falske data: album fra kunstnerside og fra søgning, "More by" → andet album → kunstnernavn → kunstnersiden åbner rigtigt.
**Ikke tjekket:** rigtige Deezer/Apple-svar (label kommer fra Deezer, ophavsretslinjen fra Apple).

## 7. "You and …" på kunstnersiden

**Hvem gør det bedst:** ingen rigtigt. Last.fm har tallene (lytninger pr. kunstner), men som en tabel. Spotify viser intet om *din* historie med en kunstner.
**Hvad NOIR manglede:** kunstnersiden sagde kun "71 plays since November" i toppen.

**Hvad jeg lavede:**
- Ny sektion nederst (over About), når du har lyttet til kunstneren mindst 5 gange: **You and Mas**.
- En trykt stribe af prikker: én søjle pr. uge fra din første lytning (mindst 12 uger, højst et år). Jo mere du lyttede den uge, jo højere søjle. Prikkerne bliver mindre mod toppen som blæk der slipper op, din travleste uge er orange (ember), og tomme uger er en svag prikket linje, så pauserne kan ses.
- Ved siden af: antal lytninger, samlet tid, første lytning, og din mest spillede sang.
- Ingen farveflade og intet nyt "pynt": sort baggrund, kun data. Den er lavet som et eget lille objekt, ikke lånt fra Your sound.

**Tjekket:** 3 automatiske tests. I browseren med 3 ugers falsk historik på Mas-siden (billede set).
**Måske ikke din smag:** det er en grafik mere på kunstnersiden. Den ligger nederst og er sort/hvid, men kan droppes alene (sin egen commit).

## 8. "Recent searches" i søgningen

**Hvem gør det bedst:** Spotify. Åbner du søgningen, står det du søgte efter sidst, med et kryds til at fjerne det.
**Hvad NOIR manglede:** den tomme søgning viste kun 3 senest spillede sange.

**Hvad jeg lavede:** det du vælger fra en søgning (kunstner, sang, album) huskes og står øverst under **Recent searches**, nyeste først, op til 5. Krydset (vises når musen er over) fjerner en. "Recently played" står stadig under, uden dubletter.

**Tjekket:** i browseren: søg "kundo" → åbn, søg "gilli lighter" → spil, åbn søgningen igen → begge står der; kryds fjerner Lighter.

## 9. "Your year" i Your sound

**Hvem gør det bedst:** Spotify Wrapped (en gang om året) og GitHubs bidrags-kalender (hver dag som en firkant). Ingen musikapp viser din lytning dag for dag hele året, når som helst.
**Hvad NOIR manglede:** Your sound så kun en uge og en måned tilbage. Med Spotify-importen kan du nu have flere års historik.

**Hvad jeg lavede:**
- Ny sektion nederst i Library → Your sound: **Your year**. Hvert døgn det seneste år er én prik i en kalender (uger på tværs, ugedage ned). Prikkens størrelse er hvor meget du lyttede den dag, så travle perioder ligner tættere tryk. Din største dag er orange, dage uden musik er bittesmå prikker, så pauserne (fx en sommerferie) kan ses.
- Over: "242 days with music · longest run 26 days". Under: din største dag, og når musen er over en prik, den dag ("Thu 27 Aug · 15 min"). Linjen har fast højde, så intet hopper.
- Vises først når du har musik på mindst 7 dage.

**Tjekket:** 3 automatiske tests (uger starter mandag, skips tæller ikke, største dag). I browseren med et falsk år (sommerferie i juli, en stor dag): billede set, hover viser den rigtige dag. Rettede en fejl hvor første måned (Dec) manglede over kalenderen.

## 10. "Appears on" på kunstnersiden

**Hvem gør det bedst:** Spotify ("Appears On": udgivelser af andre, hvor kunstneren er med).
**Hvad NOIR manglede:** var en lille kunstner med på en andens sang, kunne man kun se det, hvis sangen var i Popular.

**Hvad jeg lavede:** ny række **Appears on** efter Discography: udgivelser af andre kunstnere, hvor sangen krediterer kunstneren (beviset er krediteringen, ikke navnet). Kunstnerens egne udgivelser står ikke der. Tryk åbner albummet, play-knappen spiller sangen.

**Tjekket:** i browseren med falske data: Mas er med på Josefs "Kører Rundt" → kortet står under Appears on og åbner albummet.
**Ikke tjekket:** rigtige Deezer-data (krediteringer i Deezers toplister findes, men hvor mange features der kommer med, kan jeg ikke se herfra).

## 11. Nyt sæt nav-ikoner (kun til at prøve)

**Hvad jeg lavede:** et 5. sæt i den eksisterende ikon-skifter (klik på NOIR-logoet i dev): **Halftone**. Home er et hus, Discover en gnist og Library album-rygge på en hylde, alle tegnet af prikker, NOIRs eget materiale. Gnistens arme bliver mindre udad som et rastertryk. Det nuværende sæt er stadig standard; intet er erstattet.
**Tjekket:** tegnet i 18 og 72 px ved siden af en "Home"-tekst; første forsøg var for let ved 18 px, så prikkerne blev større, og ryggene står nu på samme bundlinje.

## 12. Kunstnerside uden net: udgivelser forsvinder ikke

**Hvad var galt (stod i POLISH):** uden net kunne kunstnersiden først vise de gemte udgivelser og så fjerne dem efter et par sekunder, fordi en ny hentning (når kunstneren blev genkendt helt) kom tom tilbage og overskrev dem.
**Hvad jeg lavede:** en tom eller fejlet genhentning for *samme* kunstner beholder det, der står. Kun når du åbner en ny kunstner, ryddes siden.
**Tjekket:** åbn Mas → genindlæs → slå Deezer fra → åbn igen: Discography og Latest release bliver stående. Ærligt: præcis den rækkefølge, der gav fejlen, kunne jeg ikke fremkalde herfra (den stod også i testen før rettelsen), så rettelsen er lavet ud fra koden.

## 13. Discover lader sig ikke kapre af én afspilning

**Hvem gør det bedst:** Spotify. Med næsten ingen historik er "Browse" verdens side; den bliver personlig gradvist.
**Hvad NOIR manglede (stod i POLISH):** én enkelt afspilning gjorde hele Discover til den kunstners side (forslag, genrer, "Because you play").
**Hvad jeg lavede:** Discover bliver først personlig, når du har lyttet til mindst 2 forskellige kunstnere de sidste 30 dage (kunstnere valgt ved første start tæller med). Indtil da: hitlister og kunstnere fra hitlisterne.
**Tjekket:** i browseren: én afspilning af Drake → "Artists on the charts" (før: Drakes nabokunstnere). Med et rigtigt bibliotek: uændret ("Because you play Mas", "Because you play Josef", "Artists you might like").

## 14. NOIR Replay for hele året (Wrapped-sæson)

**Hvem gør det bedst:** Spotify Wrapped, hvert år i december.
**Hvad NOIR manglede:** Replay viste kun sidste måned. Det er december nu.

**Hvad jeg lavede:** i december (året indtil nu) og januar (året der lige sluttede) bliver Replay-kortet i Your sound til **2026 · Your year in five cards**: intro med året som varmelinje (12 måneder), årets #1 kunstner og #1 sang, din travleste time, og til sidst "226 days with music · See you in 2027". Kræver mindst 30 lytninger det år, ellers vises måneden som før. "Save image" virker som før.

**Tjekket:** i browseren med et falsk år: kortet siger "2026", alle fem kort bladres igennem med de rigtige tal.

## 15. Store biblioteker: Favorites med 3000 sange

**Hvorfor:** efter Spotify-importen kan du have tusindvis af likede sange. Jeg testede 3000: Favorites tegnede alle rækker på én gang.
**Målt før:** 2,3 s før listen stod der, appen frøs ca. 1 s, 10 scroll-hjul tog 11 s.
**Hvad jeg lavede:** listen tegnes i bidder: de første 120 sange med det samme, flere i god tid før du når bunden. Siden har stadig fuld højde, så scroll-baren hopper ikke. Gælder Favorites og playlister.
**Målt efter:** 0,55 s, fastfrysning 0,3 s, 10 scroll-hjul 7,5 s, og alle 3000 sange kan nås.
**Ikke helt godt nok endnu:** helt nede i en kæmpe liste bliver det stadig tungt. Næste skridt ville være at kun tegne de rækker, der er på skærmen.
