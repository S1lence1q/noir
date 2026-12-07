# Natlog 2026-12-08

Skrevet til dig om morgenen. Kort og uden teknik. Alt ligger på grenen `night/2026-12-08`, intet er på den rigtige side.

## Kig på det her først

1. **Søg "mas signaler"**: sangen står nu øverst som "Top result", over kunstneren (som hos Spotify).
2. **Søg med stavefejl eller uden æ/ø/å**: "hvil i bass" og "noah carter brune ojne" finder det rigtige.
3. **Åbn Mas eller en anden lille dansk kunstner**: ny række "Worked with" nederst, og ingen gættede lande/tags i toppen.

## Droppet

- (intet endnu)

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
