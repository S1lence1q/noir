# Natlog 2026-12-08

Skrevet til dig om morgenen. Kort og uden teknik. Alt ligger på grenen `night/2026-12-08`, intet er på den rigtige side.

## Kig på det her først

1. **Søg "mas signaler"**: sangen står nu øverst som "Top result", over kunstneren (som hos Spotify).
2. **Søg med stavefejl eller uden æ/ø/å**: "hvil i bass" og "noah carter brune ojne" finder det rigtige.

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
