/*
David Dada
Casiono engine: the roulette math, with no DOM, so it can be tested on its own.
All money is in whole cents to avoid floating point drift.
*/
(function (root) {
    // American wheel, clockwise from 0. 38 pockets: 18 red, 18 black, 0 and 00 green.
    var POCKETS = ['0', '28', '9', '26', '30', '11', '7', '20', '32', '17', '5', '22', '34', '15', '3', '24', '36', '13', '1',
        '00', '27', '10', '25', '29', '12', '8', '19', '31', '18', '6', '21', '33', '16', '4', '23', '35', '14', '2'];
    var REDS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];

    function colorOf(pocket) {
        if (pocket === '0' || pocket === '00') return 'green';
        return REDS.indexOf(parseInt(pocket, 10)) > -1 ? 'red' : 'black';
    }

    // Uniform random pocket index, using the crypto RNG when there is one.
    function randomIndex() {
        var c = (typeof crypto !== 'undefined' && crypto.getRandomValues) ? crypto : null;
        if (c) {
            var buf = new Uint32Array(1), limit = Math.floor(4294967296 / POCKETS.length) * POCKETS.length;
            do { c.getRandomValues(buf); } while (buf[0] >= limit); // reject the tail so every pocket is equally likely
            return buf[0] % POCKETS.length;
        }
        return Math.floor(Math.random() * POCKETS.length);
    }

    /*
    rule: { kind: 'same' | 'stop' | 'min' | 'mult', mult: number }
    Returns the next bet in cents, or null for stop. Always inside the table limits.
    */
    function nextBet(current, rule, limits) {
        var b;
        switch (rule.kind) {
            case 'stop': return null;
            case 'min': return limits.min;
            case 'same': b = current; break;
            default: b = Math.floor(current * rule.mult); break;
        }
        return clamp(b, limits);
    }

    function isWholeCents(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }

    function clamp(b, limits) {
        return Math.min(limits.max, Math.max(limits.min, b));
    }

    /*
    state:    { bankroll, bet, spin }               (cents, cents, spins so far)
    settings: { pick: 'red'|'black', onWin, onLoss, limits: {min, max} }
    Runs up to n spins. Returns { state, rows, stop } where stop explains an early end (or null).
    */
    function run(state, settings, n, rng) {
        rng = rng || randomIndex;
        var bankroll = state.bankroll, bet = clamp(state.bet, settings.limits), spin = state.spin;
        var rows = [], stop = null;

        // Bad input never reaches the wheel: whole cents, nothing negative, nothing NaN.
        if (!isWholeCents(bankroll) || bankroll < 0 || !isWholeCents(state.bet) || state.bet <= 0) {
            return { state: state, rows: rows, stop: { reason: 'invalid' } };
        }

        for (var i = 0; i < n; i++) {
            // You can only bet money you have. This is what keeps the bankroll from ever going below $0.
            if (bet > bankroll) {
                stop = { reason: 'short', bet: bet, bankroll: bankroll };
                break;
            }
            var idx = rng(), pocket = POCKETS[idx], color = colorOf(pocket);
            var won = color === settings.pick;
            var change = won ? bet : -bet; // even money: win pays 1 to 1
            bankroll += change;
            if (bankroll < 0) throw new Error('Casiono: bankroll went below $0'); // can't happen; fail loudly if it ever does
            spin++;
            var next = nextBet(bet, won ? settings.onWin : settings.onLoss, settings.limits);
            rows.push({
                spin: spin, pocketIndex: idx, pocket: pocket, color: color, pick: settings.pick,
                bet: bet, result: won ? 'win' : 'loss', change: change, bankroll: bankroll,
                next: next === null ? bet : next
            });
            if (next === null) {
                stop = { reason: won ? 'stop-win' : 'stop-loss' };
                break;
            }
            bet = next;
        }
        return { state: { bankroll: bankroll, bet: bet, spin: spin }, rows: rows, stop: stop };
    }

    var api = { POCKETS: POCKETS, colorOf: colorOf, randomIndex: randomIndex, nextBet: nextBet, clamp: clamp, run: run };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.CasionoEngine = api;
})(this);
