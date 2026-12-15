# Casiono

**[Play it live →](https://dada-tech.github.io/Casiono/)**

A roulette strategy simulator. Bet red or black on an American, European or French wheel, set how your bet changes after a win or a loss, and run one spin or thousands to see how a strategy like Martingale actually holds up.

## How it works
- **The wheel** uses a real pocket layout, and you pick which one under **Win probability** in Table settings. Every spin picks one pocket at random:

  | Wheel | Pockets | Red or black wins | House edge |
  | --- | --- | --- | --- |
  | American (default) | 38: 18 red, 18 black, 0 and 00 | 18/38 = 47.37% | 5.26% |
  | European | 37: 18 red, 18 black, 0 | 18/37 = 48.65% | 2.70% |
  | French | 37, same as European, plus La Partage | 18/37 = 48.65% | 1.35% |

  Green pockets lose both red and black, which is where the house's edge comes from. On the French wheel, La Partage gives you half your bet back when the ball lands on 0.
- **Payouts** are even money: a win pays your bet, a loss takes it.
- **Table limits** default to $5 min and $5,000 max, typical for Las Vegas red/black. Every bet stays inside them, including the ones your strategy makes. If doubling would go past the max, the bet stays at the max.
- **No credit.** You can only bet money you have, so the bankroll can never go below $0. When you can't cover the next bet, the run stops and tells you why. When you can't cover even the table minimum, you're out: spinning is off until you buy more chips or reset.
- **Money is never created.** You start with $1,000 on the table, $1,000 in chequing and $20,000 in emergency savings. Chips come from chequing, chequing gets topped up from emergency savings, and cashing out sends chips back to chequing. "Net from betting" only counts what the wheel paid or took, so buying more chips never looks like winning.

## Controls
- **Bet**: type any whole-dollar amount, or click the chips to add to it. ½, 2× and Min adjust it quickly. Like real roulette chips there are no cents, and ½, 2× and the chips stay inside the table min and max. If your bankroll can't cover the bet, the bet field turns red.
- **Red or Black**: click a box on the table, or press ← for red and → for black.
- **On win / On loss**: keep the same bet, go back to the table min, halve it, double it, multiply by any number, or stop. Multiplied bets round down to the dollar.
- **Spins**: 1, 10, 50, 100, 1k, or type any number (up to 100,000 per click).
- **Spin**: the button, Enter, or Space.
- **Your bank** (the card on the left, beside your bankroll): buy chips from chequing, or move money from emergency savings to chequing. You type each amount; nothing is filled in for you. If you're up, the **Winning?** card under the bank cashes chips back out to chequing.
- **Table settings**: win probability (American, European or French wheel), casino min and max bet, starting bankroll, chequing and emergency savings, wheel animation (turn it off for instant big batches), and Restore defaults.
- **Reset** (or press R): resets your bankroll, accounts, and history.
- **Sound** (the speaker under the top bar): off by default. Click it to turn sound on; press M to mute again. M never turns sound on, so a stray keypress can't surprise you, and every visit starts muted. When on, you hear the ball spin (once per run, however many spins it covers), picking red or black, chips going on your bet, buying chips or cashing out, and a win or loss.

## History
Every spin goes into the spin history table. Sort any column, filter by pocket colour or result, and download it all as a CSV. Your session, settings and history are saved in your browser, so they're still there next time.

## Files
- `engine.js`: the roulette math (no page code, so it can be tested on its own in Node)
- `Casiono.js`: the page: wheel, controls, bank, sound, history
- `Casiono.css`: styles

## Run locally
Open `index.html` in a browser. No build step. The font and the history table load from a CDN.
