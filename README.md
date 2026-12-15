# Casiono

**[Play it live →](https://dada-tech.github.io/Casiono/)**

A roulette strategy simulator. Bet red or black on an American wheel, set how your bet changes after a win or a loss, and run one spin or thousands to see how a strategy like Martingale actually holds up.

## How it works
- **The wheel** is a real American layout: 38 pockets with 18 red, 18 black, 0 and 00. Every spin picks one pocket at random, so red or black wins 18/38 (about 47.4%) of the time, and green loses both.
- **Payouts** are even money: a win pays your bet, a loss takes it.
- **Table limits** default to $5 min and $5,000 max, typical for Las Vegas red/black. Every bet stays inside them, including the ones your strategy makes. If doubling would go past the max, the bet stays at the max.
- **No credit.** You can only bet money you have, so the bankroll can never go below $0. When you can't cover the next bet, the run stops and tells you why. When you can't cover even the table minimum, you're out: spinning is off until you add money or reset.
- **Money you add isn't winnings.** "Net from betting" leaves deposits out, so topping up and winning it back still shows the real loss.

## Controls
- **Bet**: type any amount, or click the chips to add to it. ½, 2× and Min adjust it quickly.
- **Red or Black**: click a box on the table, or press ← for red and → for black.
- **On win / On loss**: keep the same bet, go back to the table min, halve it, double it, multiply by any number, or stop.
- **Spins**: 1, 10, 50, 100, 1k, or type any number (up to 100,000 per click).
- **Spin**: the button, Enter, or Space.
- **+ $100**: add money to your bankroll. Deposits show up in the history.
- **Table settings**: casino min and max bet, starting bankroll, add-money amount, and wheel animation (turn it off for instant big batches).
- **Reset** (or press R): back to your starting bankroll with an empty history.
- If your bankroll can't cover the bet, the bet field turns red.

## History
Every spin and deposit goes into the history table. Sort any column, filter by pocket colour or result, and download it all as a CSV. Your session, settings and history are saved in your browser, so they're still there next time.

## Files
- `engine.js`: the roulette math (no page code, so it can be tested on its own in Node)
- `Casiono.js`: the page: wheel, controls, history
- `Casiono.css`: styles

## Run locally
Open `index.html` in a browser. No build step. The font and the history table load from a CDN.
