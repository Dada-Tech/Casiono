/*
David Dada
Casiono engine: the roulette math, with no DOM, so it can be tested on its own.
All money is in whole cents to avoid floating point drift.
*/
(function (root) {
    // American wheel, clockwise from 0. 38 pockets: 18 red, 18 black, 0 and 00 green.
    var POCKETS = ['0', '28', '9', '26', '30', '11', '7', '20', '32', '17', '5', '22', '34', '15', '3', '24', '36', '13', '1',
        '00', '27', '10', '25', '29', '12', '8', '19', '31', '18', '6', '21', '33', '16', '4', '23', '35', '14', '2'];
    // European wheel, clockwise from 0. 37 pockets: 18 red, 18 black, one green 0.
    var EURO = ['0', '32', '15', '19', '4', '21', '2', '25', '17', '34', '6', '27', '13', '36', '11', '30', '8', '23', '10',
        '5', '24', '16', '33', '1', '20', '14', '31', '9', '22', '18', '29', '7', '28', '12', '35', '3', '26'];
    var REDS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];

    /*
    The three wheels. French uses the European wheel plus La Partage: when the ball lands on 0,
    an even-money bet loses only half (half the stake comes back).
    */
    var WHEELS = {
        american: { pockets: POCKETS, partage: false },
        european: { pockets: EURO, partage: false },
        french: { pockets: EURO, partage: true }
    };
    function wheel(type) { return WHEELS[type] || WHEELS.american; }

    function colorOf(pocket) {
        if (pocket === '0' || pocket === '00') return 'green';
        return REDS.indexOf(parseInt(pocket, 10)) > -1 ? 'red' : 'black';
    }

    // Uniform random pocket index in [0, count), using the crypto RNG when there is one.
    function randomIndex(count) {
        count = count || POCKETS.length;
        var c = (typeof crypto !== 'undefined' && crypto.getRandomValues) ? crypto : null;
        if (c) {
            var buf = new Uint32Array(1), limit = Math.floor(4294967296 / count) * count;
            do { c.getRandomValues(buf); } while (buf[0] >= limit); // reject the tail so every pocket is equally likely
            return buf[0] % count;
        }
        return Math.floor(Math.random() * count);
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
            // real chips are whole dollars, so a multiplied bet rounds down to the dollar (amounts are in cents)
            default: b = Math.floor(current * rule.mult / 100) * 100; break;
        }
        return clamp(b, limits);
    }

    function isWholeCents(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }

    function clamp(b, limits) {
        return Math.min(limits.max, Math.max(limits.min, b));
    }

    /*
    state:    { bankroll, bet, spin }               (cents, cents, spins so far)
    settings: { pick: 'red'|'black', onWin, onLoss, limits: {min, max}, wheel: 'american'|'european'|'french' }
    rng(count) returns a pocket index in [0, count).
    Runs up to n spins. Returns { state, rows, stop } where stop explains an early end (or null).
    */
    function run(state, settings, n, rng) {
        rng = rng || randomIndex;
        var bankroll = state.bankroll, bet = clamp(state.bet, settings.limits), spin = state.spin;
        var rows = [], stop = null, w = wheel(settings.wheel), pockets = w.pockets;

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
            var idx = rng(pockets.length), pocket = pockets[idx], color = colorOf(pocket);
            var won = color === settings.pick;
            // La Partage (French): on 0 you get half your bet back, rounded down to whole dollars (amounts in cents)
            var partage = !won && w.partage && color === 'green';
            var change = won ? bet : partage ? -(bet - Math.floor(bet / 200) * 100) : -bet; // even money: win pays 1 to 1
            bankroll += change;
            if (bankroll < 0) throw new Error('Casiono: bankroll went below $0'); // can't happen; fail loudly if it ever does
            spin++;
            var next = nextBet(bet, won ? settings.onWin : settings.onLoss, settings.limits);
            rows.push({
                spin: spin, pocketIndex: idx, pocket: pocket, color: color, pick: settings.pick,
                bet: bet, result: won ? 'win' : 'loss', change: change, bankroll: bankroll, partage: partage || undefined,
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

    var api = { POCKETS: POCKETS, WHEELS: WHEELS, wheel: wheel, colorOf: colorOf, randomIndex: randomIndex, nextBet: nextBet, clamp: clamp, run: run };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.CasionoEngine = api;
})(this);
