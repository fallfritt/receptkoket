# Receptköket – första mobilversionen

Detta är en fristående PWA-prototyp med lokal lagring i webbläsaren.

## Ingår
- Liggande tvåkolumnslayout på större skärmar.
- Ingredienslista med avbockning.
- Portionsräknare som skalar ledande numeriska mängder.
- Import av receptdata från Schema.org/Recipe när webbplatsen tillåter direkt hämtning (CORS).
- Manuell inklistring av recepttext som reservväg.
- Lokal receptsamling, JSON-export och import.
- Wake Lock-knapp där webbläsaren stöder det.
- Grundläggande offline-cache efter första laddningen.

## Viktiga begränsningar i denna första version
En webbapp som körs helt utan server kan inte kringgå webbplatsers CORS-skydd. Därför fungerar direktläsning bara på webbplatser som tillåter sådan hämtning. För övriga webbplatser används manuell inklistring tills vi lägger till en liten serverbaserad extraktionstjänst vid flytten till Fujitsu.

Lagringen är lokal per webbläsare/enhet. Exportera samlingen regelbundet om du vill säkerhetskopiera den. När appen senare får serverstöd kan samma JSON-format användas för import.

## Köra appen
PWA-installation och service worker kräver normalt HTTPS eller localhost. För test på dator kan du köra:
`python -m http.server 8000`
Öppna sedan `http://localhost:8000`.

För att testa på mobil behöver projektet publiceras på en HTTPS-adress, exempelvis GitHub Pages. Det kräver ingen egen serverdator och kan göras kostnadsfritt. När du vill flytta till Fujitsu kopierar vi samma projektfiler dit.

## Nästa steg
1. Publicera första versionen på en HTTPS-adress.
2. Installera på Android och testa i liggande läge.
3. Prova några receptwebbplatser och justera extraktionen.
4. Därefter lägga till bättre parsning för mängder, enheter och textrecept.
