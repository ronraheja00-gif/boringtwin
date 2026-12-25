# Boring Twin

Every trade you make, next to the same money put into a plain Nifty 50 index fund on the same days.

## Run it

Needs Node 20 or newer.

```bash
npm install
npm run build
npm start
```

Open http://localhost:4173. For development use `npm run dev`. Behind a proxy, set `NODE_USE_ENV_PROXY=1` (Node 22.21+).

## What it does

- **Overview** shows your money, the twin's money and the gap. A guess comes first, the real number after.
- **Confidence check** asks how sure you were about one buy at a time, then shows how it did.
- **F&O** and **IPOs** compare the same cash in the index fund.
- **Next trade (beta)** shows your own record with that kind of trade before you place one, beside how the fund did over the same length of time. Saved plans are tracked against the fund. Nothing is blocked.
- **When you are ahead**, the risk taken and the lead without your best trade are shown beside the gain.
- **Import** reads CSV and XLSX tradebooks (Zerodha format, Groww-style order history, or any file after matching columns). Sells with no buy are flagged, and known IPO allotments are filled in.
- **Report** prints to PDF or exports CSV. Trades stay in the browser; the server only receives ticker symbols and search text.

## Data

| What | Source |
|---|---|
| Twin: UTI Nifty 50 Index Fund, Direct, Growth (120716) | AMFI NAVs through mfapi.in |
| Share prices, splits, bonuses, dividends | Yahoo Finance (unofficial endpoint) |
| F&O and share prices in the example | NSE bhavcopy |
| IPO issue details | `data/ipos.json`, with a source link per issue |

Live data is cached for three hours. If a source is down, the app uses the copy in `data/`. Refresh that copy with `npm run snapshot` (needs `unzip`).

The example is not a real person. It follows fixed rules at real prices, listed at the top of `scripts/example.mjs`.

## How the numbers work

`src/lib/engine.ts` matches buys and sells first in, first out, then runs two accounts with the same deposits. Sale cash waits for the next trade, so reusing it is not a new deposit. The full method and its limits are on the Method page.

`npm test` checks the engine, the file readers and the example book against the real price files.
