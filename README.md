# Notesbog

Dagbog og opslagsværk over de mennesker, du kender. Skriv en note, sæt `@` foran et navn, og find alt om personen samlet ét sted. Lavet til iPhone og virker uden net.

## Læg den på iPhone

1. Åbn <https://mikkler13.github.io/Notesbog/> i Safari.
2. Tryk på **Del** og derefter **Føj til hjemmeskærm**.
3. Åbn Notesbog fra hjemmeskærmen, og skriv dine noter dér. Noter skrevet i Safari følger ikke med over i appen.

## Diktér en note

Tryk på **Ny note** og derefter på mikrofonen på iPhones tastatur. Når du trykker **Færdig**, kobles de navne, appen kender. Sig "ny person Sofie Lund" for at oprette en person undervejs.

## Dine data

Noter og personer gemmes kun på din egen enhed og sendes ikke nogen steder hen. Koden i dette repo er offentlig, men dine noter kommer aldrig med.

Sletter du appen fra hjemmeskærmen, forsvinder noterne. Tryk derfor på skyen øverst under **Noter**, og gem jævnligt en kopi i iCloud Drive. Kopien er en zip-fil med alt til gendannelse samt dine noter som Markdown. Den er ikke krypteret.

## Status

- [x] Trin 1: noter, `@navn`, personkort og lagring
- [x] Trin 2: citater, fakta og begivenheder fra markeret tekst samt søgning
- [x] Trin 3: backup, gendannelse og kommende datoer
- [x] Trin 4: finpudsning

## Udvikling

Almindelig HTML, CSS og JavaScript uden byggetrin eller afhængigheder.

```sh
npm start   # http://localhost:8000
npm test
npm run stamp   # sæt ny version i sw.js, før du pusher ændringer
```

| Fil | Indhold |
|---|---|
| `js/app.js` | Skærme og navigation |
| `js/mentions.js` | Finder og foreslår `@navne` i tekst |
| `js/categories.js` | Dine egne kategorier på personkort |
| `js/factsheet.js` | Arket til fakta, citater og begivenheder |
| `js/dates.js` | Læser danske datoer og finder de kommende |
| `js/relations.js` | Forbindelser mellem personer |
| `js/search.js` | Søgning |
| `js/backup.js` | Kopi, gendannelse og Markdown |
| `js/speech.js` | Kobler navne i dikteret tekst |
| `js/store.js` | Lagring på enheden |
| `js/ui.js` | Fælles byggeklodser |
| `sw.js` | Gør appen brugbar offline. Nye filer skal tilføjes i `FILES` |
