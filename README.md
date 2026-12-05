# Bespotted

![Bespotted](assets/store-feature-1024x500.png)

Lokalna mapa ludzi z okolicy. A local map of people nearby.

[Otwórz aplikację](https://app.be-spotted.org) · [Licencja AGPL-3.0-only](LICENSE)

## Co tu jest

- `src/`: aplikacja na Androida i iOS (Expo, React Native)
- `webapp/`: aplikacja w przeglądarce (Vite, współdzieli `src/`)
- `backend/`: API (Rust, Axum, PostgreSQL)
- `admin/`: panel moderacji
- `website/`: strona be-spotted.org

## Uruchomienie

```sh
npm install && npm start          # aplikacja mobilna
cd webapp && npm install && npm run dev   # aplikacja w przeglądarce
```

Backend potrzebuje PostgreSQL, zmienne opisuje `.env.example`.

## Zmiany

Kod jest publiczny do wglądu. Rozwój dzieje się w prywatnym repo, więc pull requesty nie są przyjmowane. Błąd lub pomysł? Napisz przez formularz w aplikacji.

Source is published for transparency. Pull requests are not accepted.
