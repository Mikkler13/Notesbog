# Notesbog

Dagbog og opslagsværk over de mennesker, du kender. Skriv en note, sæt `@` foran et navn, og find alt om personen samlet ét sted. Lavet til iPhone og virker uden net.

## Læg den på iPhone

1. Åbn <https://mikkler13.github.io/Notesbog/> i Safari.
2. Tryk på **Del** og derefter **Føj til hjemmeskærm**.
3. Åbn Notesbog fra hjemmeskærmen, og skriv dine noter dér. Noter skrevet i Safari følger ikke med over i appen.

## Dine data

Noter og personer gemmes kun på din egen enhed og sendes ikke nogen steder hen. Koden i dette repo er offentlig, men dine noter kommer aldrig med.

**Der er ingen backup endnu.** Sletter du appen fra hjemmeskærmen, forsvinder noterne.

## Status

- [x] Trin 1: noter, `@navn`, personkort og lagring
- [ ] Trin 2: citater, fakta og begivenheder fra markeret tekst samt søgning
- [ ] Trin 3: backup, gendannelse og kommende datoer
- [ ] Trin 4: finpudsning

## Udvikling

Almindelig HTML, CSS og JavaScript uden byggetrin eller afhængigheder.

```sh
npm start   # http://localhost:8000
npm test
```

| Fil | Indhold |
|---|---|
| `js/app.js` | Skærme og navigation |
| `js/mentions.js` | Finder og foreslår `@navne` i tekst |
| `js/store.js` | Lagring på enheden |
| `sw.js` | Gør appen brugbar offline. Nye filer skal tilføjes i `FILES` |
