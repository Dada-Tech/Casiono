/*
David Dada
Casiono 2.0: UI. The roulette math lives in engine.js.
*/
(function () {
    'use strict';

    var E = window.CasionoEngine;
    var $ = function (id) { return document.getElementById(id); };
    var KEY = 'casiono-v2';
    var HISTORY_KEEP = 20000; // rows kept between visits
    var MAX_SPINS = 100000;   // per click
    var STEP = 360 / E.POCKETS.length;
    var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

    var DEFAULT_SETTINGS = { min: 500, max: 500000, start: 100000, add: 10000, animate: true };

    // ---------- money ----------
    function fmt(c, signed) {
        var neg = c < 0, a = Math.abs(c);
        var s = '$' + (a / 100).toLocaleString('en-US', { minimumFractionDigits: a % 100 ? 2 : 0, maximumFractionDigits: 2 });
        if (neg) return '−' + s;
        return signed && c > 0 ? '+' + s : s;
    }
    function short(c) {
        var d = c / 100;
        if (d >= 1000000) return '$' + +(d / 1000000).toFixed(1) + 'm';
        if (d >= 1000) return '$' + +(d / 1000).toFixed(1) + 'k';
        return fmt(c);
    }
    // "$1,250.50" / "1.5k" -> cents, or NaN
    function parseMoney(str) {
        var s = String(str).trim().toLowerCase().replace(/[$,\s]/g, '');
        var mult = 1;
        if (/k$/.test(s)) { mult = 1000; s = s.slice(0, -1); }
        else if (/m$/.test(s)) { mult = 1000000; s = s.slice(0, -1); }
        if (!/^\d*\.?\d+$/.test(s) && !/^\d+\.$/.test(s)) return NaN;
        return Math.round(parseFloat(s) * mult * 100);
    }
    function dollarsField(c) { return (c / 100).toFixed(c % 100 ? 2 : 0); }

    // ---------- state ----------
    function fresh(settings) {
        var st = settings || Object.assign({}, DEFAULT_SETTINGS);
        return {
            settings: st, pick: 'red', onWin: 'min', onLoss: '2', winMult: 1.5, lossMult: 3, spinsN: 1,
            state: { bankroll: st.start, bet: st.min, spin: 0 },
            history: [], wheelAngle: 0, lastIndex: null
        };
    }
    function load() {
        try {
            var s = JSON.parse(localStorage.getItem(KEY));
            if (s && s.state && s.settings && validSave(s)) return s;
        } catch (e) { /* fall through */ }
        return null;
    }
    // A saved session is only used if every amount in it is sane; otherwise start fresh.
    function validSave(s) {
        var cents = function (v, allowZero) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v && (allowZero ? v >= 0 : v > 0); };
        var st = s.settings;
        if (!cents(s.state.bankroll, true) || !cents(s.state.bet) || !cents(st.min) || !cents(st.max) ||
            !cents(st.start) || !cents(st.add) || st.min > st.max || !Array.isArray(s.history)) return false;
        return s.history.every(function (r) { return cents(r.bankroll, true); });
    }
    function save() {
        try {
            var copy = Object.assign({}, S, { history: S.history.slice(-HISTORY_KEEP) });
            localStorage.setItem(KEY, JSON.stringify(copy));
        } catch (e) { /* storage full or blocked: keep going without saving */ }
    }
    var S = load() || fresh();

    // ---------- wheel ----------
    function polar(r, deg) {
        var a = deg * Math.PI / 180;
        return [(r * Math.sin(a)).toFixed(2), (-r * Math.cos(a)).toFixed(2)];
    }
    function buildWheel() {
        var fill = { red: '#c8202f', black: '#15191a', green: '#128a4a' };
        var parts = [
            '<svg viewBox="-200 -200 400 400" xmlns="http://www.w3.org/2000/svg">',
            '<defs>',
            '<radialGradient id="wood" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#9a5a2c"/><stop offset=".8" stop-color="#5a2c12"/><stop offset="1" stop-color="#3a1a08"/></radialGradient>',
            '<radialGradient id="cone" cx="50%" cy="45%" r="55%"><stop offset="0" stop-color="#7a4520"/><stop offset="1" stop-color="#2e1606"/></radialGradient>',
            '<linearGradient id="brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe9a3"/><stop offset=".5" stop-color="#c9973a"/><stop offset="1" stop-color="#7a5418"/></linearGradient>',
            '</defs>',
            '<circle r="198" fill="url(#wood)"/>',
            '<circle r="186" fill="#1a0e06"/>',
            '<circle r="170" fill="#2a170a" stroke="#00000088" stroke-width="2"/>'
        ];
        E.POCKETS.forEach(function (p, i) {
            var a0 = (i - 0.5) * STEP, a1 = (i + 0.5) * STEP;
            var o0 = polar(166, a0), o1 = polar(166, a1), n1 = polar(118, a1), n0 = polar(118, a0);
            parts.push('<path d="M' + o0 + ' A166 166 0 0 1 ' + o1 + ' L' + n1 + ' A118 118 0 0 0 ' + n0 + ' Z" fill="' +
                fill[E.colorOf(p)] + '" stroke="url(#brass)" stroke-width="1.2"/>');
            var t = polar(149, i * STEP);
            parts.push('<text x="' + t[0] + '" y="' + t[1] + '" transform="rotate(' + (i * STEP).toFixed(2) + ' ' + t[0] + ' ' + t[1] +
                ')" text-anchor="middle" dominant-baseline="central" font-family="Geist, sans-serif" font-size="14" font-weight="700" fill="#f4efe6">' + p + '</text>');
        });
        parts.push(
            '<circle r="132" fill="none" stroke="#00000055" stroke-width="1"/>',
            '<circle r="118" fill="url(#cone)" stroke="url(#brass)" stroke-width="2.5"/>',
            '<circle r="78" fill="none" stroke="#ffffff10" stroke-width="1"/>'
        );
        // brass turret with four arms
        for (var k = 0; k < 4; k++) {
            var e = polar(62, k * 90 + 45);
            parts.push('<line x1="0" y1="0" x2="' + e[0] + '" y2="' + e[1] + '" stroke="url(#brass)" stroke-width="7" stroke-linecap="round"/>',
                '<circle cx="' + e[0] + '" cy="' + e[1] + '" r="7" fill="url(#brass)"/>');
        }
        parts.push('<circle r="22" fill="url(#brass)"/><circle r="9" fill="#ffe9a3"/></svg>');
        $('wheel').innerHTML = parts.join('');
    }

    var wheelEl, ballLayer, ball;
    function ballRadius(fraction) { return wheelEl.clientWidth / 2 * fraction; }
    var BALL_REST = 132 / 200, BALL_TRACK = 178 / 200;

    function placeAtRest() {
        wheelEl.style.transform = 'rotate(' + S.wheelAngle + 'deg)';
        if (S.lastIndex === null) { ball.style.opacity = 0; return; }
        ball.style.opacity = 1;
        ball.style.transform = 'translateY(' + (-ballRadius(BALL_REST)) + 'px)';
        ballLayer.style.transform = 'rotate(0deg)';
    }

    // Spin the wheel so pocket `index` ends under the pointer, with the ball dropping into it.
    function animateTo(index, duration) {
        var from = S.wheelAngle;
        var want = ((-index * STEP) % 360 + 360) % 360;
        var turns = duration > 2500 ? 5 : 3;
        var to = from + turns * 360 + (((want - from) % 360) + 360) % 360;
        S.wheelAngle = to % 360;
        if (!wheelEl.animate || duration <= 0) {
            S.lastIndex = index; placeAtRest(); return Promise.resolve();
        }
        var track = ballRadius(BALL_TRACK), rest = ballRadius(BALL_REST);
        var ballTurns = -(turns + 3) * 360;
        ball.style.opacity = 1;
        var easing = 'cubic-bezier(.12,.62,.22,1)';
        var w = wheelEl.animate([{ transform: 'rotate(' + from + 'deg)' }, { transform: 'rotate(' + to + 'deg)' }],
            { duration: duration, easing: easing, fill: 'forwards' });
        ballLayer.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(' + ballTurns + 'deg)' }],
            { duration: duration, easing: easing, fill: 'forwards' });
        ball.animate([
            { transform: 'translateY(' + -track + 'px)' },
            { transform: 'translateY(' + -track + 'px)', offset: .55 },
            { transform: 'translateY(' + -(rest + 10) + 'px)', offset: .78 },
            { transform: 'translateY(' + -(rest + 4) + 'px)', offset: .86 },
            { transform: 'translateY(' + -rest + 'px)' }
        ], { duration: duration, easing: 'ease-out', fill: 'forwards' });
        return w.finished.then(function () {
            S.lastIndex = index;
            wheelEl.getAnimations().forEach(function (a) { a.cancel(); });
            ballLayer.getAnimations().forEach(function (a) { a.cancel(); });
            ball.getAnimations().forEach(function (a) { a.cancel(); });
            placeAtRest();
        });
    }

    // ---------- inputs ----------
    function ruleFor(v, mult) {
        if (v === 'custom') return { kind: 'mult', mult: mult };
        if (v === 'same' || v === 'stop' || v === 'min') return { kind: v };
        return { kind: 'mult', mult: parseFloat(v) };
    }
    function readMult(input) {
        var m = parseFloat(input.value);
        var ok = isFinite(m) && m > 0;
        input.parentNode.classList.toggle('error', !ok);
        return ok ? m : null;
    }
    function say(text, warn) {
        var m = $('msg');
        m.textContent = text || '';
        m.classList.toggle('warn', !!warn);
    }

    // ---------- spin ----------
    var busy = false;
    function spin() {
        if (busy) return;
        var limits = { min: S.settings.min, max: S.settings.max };
        if (S.state.bankroll < limits.min) {
            say('You\'re out of money for this table. Add money or press R to reset.', true);
            return;
        }
        var betIn = $('bet'), betC = parseMoney(betIn.value);
        betIn.parentNode.classList.toggle('error', !(betC > 0));
        if (!(betC > 0)) { say('Enter a bet amount, like 5 or 25.50.', true); return; }

        var n = parseInt($('spinsN').value, 10);
        $('spinsN').parentNode.classList.toggle('error', !(n >= 1));
        if (!(n >= 1)) { say('Enter how many spins to run, 1 or more.', true); return; }
        if (n > MAX_SPINS) { n = MAX_SPINS; $('spinsN').value = n; }

        var winMult = S.onWin === 'custom' ? readMult($('winMult')) : 1;
        var lossMult = S.onLoss === 'custom' ? readMult($('lossMult')) : 1;
        if (winMult === null || lossMult === null) { say('Multipliers need to be a number above 0, like 1.5.', true); return; }
        S.winMult = winMult; S.lossMult = lossMult;

        var note = '';
        var clamped = E.clamp(betC, limits);
        if (clamped !== betC) note = 'Bet moved to the table ' + (betC < limits.min ? 'minimum' : 'maximum') + ' of ' + fmt(clamped) + '. ';

        var res = E.run({ bankroll: S.state.bankroll, bet: clamped, spin: S.state.spin }, {
            pick: S.pick, limits: limits,
            onWin: ruleFor(S.onWin, winMult), onLoss: ruleFor(S.onLoss, lossMult)
        }, n);

        if (res.stop && res.stop.reason === 'invalid') {
            say('That bet or bankroll isn\'t a valid amount. Press R to reset.', true);
            return;
        }
        if (!res.rows.length) {
            S.state.bet = res.state.bet;
            renderBet();
            say(note + 'Your ' + fmt(res.state.bankroll) + ' bankroll can\'t cover a ' + fmt(res.state.bet) + ' bet. Add money or lower the bet.', true);
            return;
        }

        var last = res.rows[res.rows.length - 1];
        var duration = (!S.settings.animate || reduceMotion) ? 0 : (n === 1 ? 4200 : 1800);
        busy = true;
        $('spinBtn').disabled = true;
        say(note + (n > 1 ? 'Running ' + n.toLocaleString() + ' spins…' : 'No more bets…'));
        $('result').textContent = '';

        animateTo(last.pocketIndex, duration).then(function () {
            var now = new Date().toISOString();
            res.rows.forEach(function (r) { r.type = 'spin'; r.time = now; });
            S.state = res.state;
            S.history = S.history.concat(res.rows);
            addRows(res.rows);
            showResult(last, res.rows);
            say(note + summary(res, n), !!(res.stop && res.stop.reason === 'short'));
            renderAll();
            save();
            busy = false;
            renderAll();
        });
    }

    function plural(n, one, many) { return n.toLocaleString() + ' ' + (n === 1 ? one : (many || one + 's')); }

    function summary(res, n) {
        var rows = res.rows, w = 0, net = 0;
        rows.forEach(function (r) { if (r.result === 'win') w++; net += r.change; });
        var text = rows.length > 1
            ? 'Ran ' + rows.length.toLocaleString() + ' spins: ' + plural(w, 'win') + ', ' + plural(rows.length - w, 'loss', 'losses') + ', ' + fmt(net, true) + ' overall.'
            : '';
        if (!res.stop) return text;
        if (res.stop.reason === 'short')
            return (text ? text + ' ' : '') + 'Stopped' + (rows.length < n ? ' early' : '') + ': your ' + fmt(res.stop.bankroll) +
                ' bankroll can\'t cover the next ' + fmt(res.stop.bet) + ' bet.';
        if (rows.length < n) return (text ? text + ' ' : '') + 'Stopped on a ' + (res.stop.reason === 'stop-win' ? 'win' : 'loss') + ', as your rule says.';
        return text;
    }

    function showResult(last) {
        var color = last.color === 'green' ? 'green' : last.color;
        var won = last.result === 'win';
        $('result').innerHTML = '<span class="pocket-tag p-' + color + '">' + last.pocket + '</span> ' + color + '. ' +
            '<span class="' + (won ? 'win' : 'loss') + '">' + (won ? 'You win ' + fmt(last.change) : 'You lose ' + fmt(-last.change)) + '</span>';
    }

    // ---------- money in and out ----------
    function addMoney() {
        var amt = S.settings.add;
        S.state.bankroll += amt;
        var row = { type: 'deposit', time: new Date().toISOString(), change: amt, bankroll: S.state.bankroll };
        S.history.push(row);
        addRows([row]);
        say('Added ' + fmt(amt) + ' to your bankroll.');
        renderAll(); save();
    }

    function newSession() {
        if (S.history.length && !confirm('Reset? This clears your history and sets your bankroll back to ' + fmt(S.settings.start) + '.')) return;
        var keep = { pick: S.pick, onWin: S.onWin, onLoss: S.onLoss, winMult: S.winMult, lossMult: S.lossMult, spinsN: S.spinsN };
        S = Object.assign(fresh(S.settings), keep);
        if (table) table.clearData();
        $('result').textContent = 'Place a bet and spin.';
        say('Reset. Your bankroll is back to ' + fmt(S.state.bankroll) + '.');
        syncInputs(); placeAtRest(); renderAll(); save();
    }

    function clearHistory() {
        if (!S.history.length) return;
        if (!confirm('Clear all ' + S.history.length.toLocaleString() + ' history rows? Your bankroll stays as it is.')) return;
        S.history = [];
        if (table) table.clearData();
        renderAll(); save();
    }

    // ---------- rendering ----------
    function stats() {
        var spins = 0, wins = 0, deposits = 0, run = 0, longest = 0;
        var start = S.settings.start, peak = null, low = null;
        // bankroll before the first row we still have
        var first = S.history[0];
        var bank = first ? first.bankroll - first.change : S.state.bankroll;
        peak = low = bank;
        S.history.forEach(function (r) {
            if (r.type === 'deposit') { deposits += r.change; }
            else {
                spins++;
                if (r.result === 'win') { wins++; run = 0; } else { run++; longest = Math.max(longest, run); }
            }
            peak = Math.max(peak, r.bankroll); low = Math.min(low, r.bankroll);
        });
        var startBank = first ? first.bankroll - first.change : start;
        return { spins: spins, wins: wins, losses: spins - wins, deposits: deposits, longest: longest,
                 net: S.state.bankroll - startBank - deposits, peak: peak, low: low };
    }

    function renderBet() {
        $('bet').value = dollarsField(S.state.bet);
        renderStack();
    }

    // The bet the table would actually take (inside the limits), or null if the field isn't a valid amount.
    function effectiveBet() {
        var c = parseMoney($('bet').value);
        return c > 0 ? E.clamp(c, { min: S.settings.min, max: S.settings.max }) : null;
    }
    // Red bet field whenever the bankroll can't cover the bet. Returns true if it's covered.
    function checkCover() {
        var b = effectiveBet(), field = $('bet');
        if (b === null) return false;
        var short = b > S.state.bankroll;
        field.parentNode.classList.toggle('error', short);
        field.setAttribute('aria-invalid', short);
        return !short;
    }

    function renderStack() {
        checkCover();
        var c = parseMoney($('bet').value);
        document.querySelectorAll('.box').forEach(function (b) {
            var on = b.dataset.pick === S.pick;
            b.setAttribute('aria-checked', on);
            var st = b.querySelector('.stack');
            st.innerHTML = on && c > 0 ? '<span class="chip ' + chipClass(c) + '">' + short(c).replace('$', '') + '</span>' : '';
        });
    }
    function chipClass(c) {
        if (c >= 100000) return 'c1k';
        if (c >= 50000) return 'c500';
        if (c >= 10000) return 'c100';
        if (c >= 2500) return 'c25';
        if (c >= 500) return 'c5';
        return 'c1';
    }

    function renderAll() {
        var bank = $('bankroll');
        bank.textContent = fmt(S.state.bankroll);
        bank.classList.toggle('down', S.state.bankroll < S.settings.start);
        $('addMoney').textContent = '+ ' + short(S.settings.add);
        $('bustedAdd').textContent = 'Add ' + short(S.settings.add);
        $('plaqueMin').textContent = short(S.settings.min);
        $('plaqueMax').textContent = short(S.settings.max);
        renderBet();

        var st = stats();
        $('stSpins').textContent = st.spins.toLocaleString();
        $('stWins').textContent = st.wins.toLocaleString();
        $('stLosses').textContent = st.losses.toLocaleString();
        $('stRate').textContent = st.spins ? (st.wins / st.spins * 100).toFixed(1) + '%' : '–';
        var net = $('stNet');
        net.textContent = fmt(st.net, true);
        net.className = st.net > 0 ? 'pos' : st.net < 0 ? 'neg' : '';
        $('stPeak').textContent = fmt(st.peak);
        $('stLow').textContent = fmt(st.low);
        $('stRun').textContent = st.longest;
        $('stAdded').textContent = fmt(st.deposits);

        // Out of money: the bankroll can't cover even the table minimum. Spinning is off until you add money.
        var busted = S.state.bankroll < S.settings.min;
        $('spinBtn').disabled = busy || busted;
        $('rail').classList.toggle('busted', busted);
        $('busted').hidden = !busted;
        if (busted) $('bustedText').textContent = 'You\'re out. ' + fmt(S.state.bankroll) + ' is below the ' + fmt(S.settings.min) + ' table minimum.';

        var spinsOnly = S.history.filter(function (r) { return r.type === 'spin'; });
        $('recent').innerHTML = spinsOnly.slice(-14).reverse().map(function (r) {
            return '<li class="p-' + r.color + '" title="Spin ' + r.spin + '">' + r.pocket + '</li>';
        }).join('');

        var count = S.history.length;
        $('histSub').textContent = count ? count.toLocaleString() + ' rows, newest first. Sort by any column or filter from the header.' : 'Every spin and deposit this session.';
        var wasHidden = $('historyTable').hidden;
        $('histEmpty').hidden = count > 0;
        $('historyTable').hidden = count === 0;
        // Tabulator can't measure a hidden table, so redraw it the moment it appears
        if (table && wasHidden && count > 0) table.redraw(true);
    }

    function syncInputs() {
        $('onWin').value = S.onWin;
        $('onLoss').value = S.onLoss;
        $('winMult').value = S.winMult;
        $('lossMult').value = S.lossMult;
        $('winMultWrap').hidden = S.onWin !== 'custom';
        $('lossMultWrap').hidden = S.onLoss !== 'custom';
        $('spinsN').value = S.spinsN;
        syncSeg();
        $('tableMin').value = dollarsField(S.settings.min);
        $('tableMax').value = dollarsField(S.settings.max);
        $('startCash').value = dollarsField(S.settings.start);
        $('addAmt').value = dollarsField(S.settings.add);
        $('animate').checked = S.settings.animate;
    }
    function syncSeg() {
        document.querySelectorAll('.seg button').forEach(function (b) {
            b.setAttribute('aria-checked', String(parseInt(b.dataset.n, 10) === S.spinsN));
        });
    }

    // ---------- history table ----------
    var table = null;
    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function moneyCol(title, field, signed) {
        return {
            title: title, field: field, sorter: 'number', hozAlign: 'right', headerHozAlign: 'right', minWidth: 100,
            formatter: function (c) {
                var v = c.getValue();
                if (v === undefined || v === null || v === '') return '';
                var cls = signed ? (v > 0 ? 'pos' : v < 0 ? 'neg' : '') : '';
                return '<span class="' + cls + '">' + fmt(v, signed) + '</span>';
            },
            accessorDownload: function (v) { return v === undefined || v === null ? '' : (v / 100).toFixed(2); }
        };
    }
    function buildTable() {
        if (typeof Tabulator === 'undefined') {
            $('historyTable').innerHTML = '<p class="hint">The history table couldn\'t load (no internet?). Your spins are still saved.</p>';
            return;
        }
        table = new Tabulator('#historyTable', {
            data: S.history.slice().reverse(),
            height: 460,
            layout: 'fitColumns',
            placeholder: 'No rows match the filter.',
            initialSort: [{ column: 'seq', dir: 'desc' }],
            rowFormatter: function (row) { row.getElement().classList.toggle('is-deposit', row.getData().type === 'deposit'); },
            columns: [
                { title: '#', field: 'seq', sorter: 'number', visible: false, download: false },
                { title: 'Spin', field: 'spin', sorter: 'number', width: 80, headerFilter: 'input', headerFilterPlaceholder: 'Find' },
                {
                    title: 'Pocket', field: 'pocket', width: 100, headerFilter: 'list',
                    headerFilterParams: { values: { '': 'Any', red: 'Red', black: 'Black', green: 'Green' } },
                    headerFilterFunc: function (h, v, row) { return !h || row.color === h; },
                    formatter: function (c) {
                        var d = c.getRow().getData();
                        return d.type === 'deposit' ? '' : '<span class="pocket-tag p-' + d.color + '">' + esc(d.pocket) + '</span>';
                    },
                    accessorDownload: function (v, d) { return d.type === 'deposit' ? '' : v + ' ' + d.color; }
                },
                { title: 'Bet on', field: 'pick', width: 90, formatter: function (c) { var v = c.getValue(); return v ? v[0].toUpperCase() + v.slice(1) : ''; } },
                moneyCol('Bet', 'bet'),
                {
                    title: 'Result', field: 'result', width: 110, headerFilter: 'list',
                    headerFilterParams: { values: { '': 'Any', win: 'Win', loss: 'Loss', deposit: 'Deposit' } },
                    headerFilterFunc: function (h, v, row) { return !h || (row.type === 'deposit' ? 'deposit' : row.result) === h; },
                    formatter: function (c) {
                        var d = c.getRow().getData();
                        if (d.type === 'deposit') return '<span class="tag deposit">Deposit</span>';
                        return '<span class="tag ' + d.result + '">' + (d.result === 'win' ? 'Win' : 'Loss') + '</span>';
                    },
                    accessorDownload: function (v, d) { return d.type === 'deposit' ? 'deposit' : v; }
                },
                moneyCol('Change', 'change', true),
                moneyCol('Bankroll', 'bankroll'),
                moneyCol('Next bet', 'next'),
                {
                    title: 'Time', field: 'time', minWidth: 150,
                    formatter: function (c) { var v = c.getValue(); return v ? new Date(v).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }) : ''; }
                }
            ]
        });
    }
    var seq = 0;
    function withSeq(rows) { rows.forEach(function (r) { if (r.seq === undefined) r.seq = ++seq; }); return rows; }
    function addRows(rows) {
        withSeq(rows);
        if (!table) return;
        table.addData(rows.slice().reverse(), true);
        var sorters = table.getSorters();
        if (sorters.length) table.setSort(sorters.map(function (x) { return { column: x.field, dir: x.dir }; }));
        else table.setSort('seq', 'desc');
    }

    // ---------- settings ----------
    function openSettings() { $('settings').hidden = false; $('scrim').hidden = false; $('tableMin').focus(); }
    function closeSettings() {
        if (!applySettings()) return;
        $('settings').hidden = true; $('scrim').hidden = true; $('openSettings').focus();
    }
    function applySettings() {
        var vals = {}, bad = false;
        [['tableMin', 'min'], ['tableMax', 'max'], ['startCash', 'start'], ['addAmt', 'add']].forEach(function (p) {
            var c = parseMoney($(p[0]).value), ok = c > 0;
            $(p[0]).parentNode.classList.toggle('error', !ok);
            if (!ok) bad = true;
            vals[p[1]] = c;
        });
        var msg = $('settingsMsg');
        if (bad) { msg.textContent = 'Every amount needs to be above $0.'; msg.className = 'dock-msg warn'; return false; }
        if (vals.min > vals.max) {
            $('tableMin').parentNode.classList.add('error'); $('tableMax').parentNode.classList.add('error');
            msg.textContent = 'The min bet has to be at or below the max bet.'; msg.className = 'dock-msg warn';
            return false;
        }
        msg.textContent = '';
        Object.assign(S.settings, vals, { animate: $('animate').checked });
        renderAll(); save();
        return true;
    }

    // ---------- wire up ----------
    function init() {
        wheelEl = $('wheel'); ballLayer = $('ballLayer'); ball = $('ball');
        buildWheel();
        withSeq(S.history);
        seq = S.history.length;
        syncInputs();
        renderAll();
        buildTable();
        requestAnimationFrame(placeAtRest);
        window.addEventListener('resize', function () { if (!busy) placeAtRest(); });

        $('dock').addEventListener('submit', function (e) { e.preventDefault(); spin(); });
        $('addMoney').addEventListener('click', addMoney);
        $('bustedAdd').addEventListener('click', addMoney);
        $('bustedReset').addEventListener('click', newSession);
        $('resetSession').addEventListener('click', newSession);
        $('clearHistory').addEventListener('click', clearHistory);
        $('downloadCsv').addEventListener('click', function () {
            if (table && S.history.length) table.download('csv', 'casiono-history-' + new Date().toISOString().slice(0, 10) + '.csv');
        });
        $('openSettings').addEventListener('click', openSettings);
        $('closeSettings').addEventListener('click', closeSettings);
        $('scrim').addEventListener('click', closeSettings);
        $('plaque').addEventListener('click', openSettings);

        document.querySelectorAll('.box').forEach(function (b) {
            b.addEventListener('click', function () { S.pick = b.dataset.pick; renderStack(); save(); });
        });
        document.querySelectorAll('.chips .chip').forEach(function (c) {
            c.addEventListener('click', function () {
                var cur = parseMoney($('bet').value);
                S.state.bet = (cur > 0 ? cur : 0) + parseInt(c.dataset.chip, 10);
                renderBet(); save();
            });
        });
        document.querySelectorAll('[data-bet]').forEach(function (b) {
            b.addEventListener('click', function () {
                var cur = parseMoney($('bet').value);
                if (!(cur > 0)) cur = S.settings.min;
                var kind = b.dataset.bet;
                S.state.bet = kind === 'min' ? S.settings.min : kind === 'half' ? Math.max(1, Math.floor(cur / 2)) : cur * 2;
                renderBet(); save();
            });
        });
        $('bet').addEventListener('input', function () {
            var c = parseMoney(this.value);
            if (c > 0) S.state.bet = c;
            this.parentNode.classList.remove('error');
            renderStack();
            var b = effectiveBet();
            if (b !== null && b > S.state.bankroll) say('Your ' + fmt(S.state.bankroll) + ' bankroll can\'t cover a ' + fmt(b) + ' bet.', true);
            else if ($('msg').classList.contains('warn')) say('');
        });
        $('bet').addEventListener('change', save);

        $('onWin').addEventListener('change', function () { S.onWin = this.value; $('winMultWrap').hidden = S.onWin !== 'custom'; save(); });
        $('onLoss').addEventListener('change', function () { S.onLoss = this.value; $('lossMultWrap').hidden = S.onLoss !== 'custom'; save(); });
        $('winMult').addEventListener('change', function () { var m = readMult(this); if (m) { S.winMult = m; save(); } });
        $('lossMult').addEventListener('change', function () { var m = readMult(this); if (m) { S.lossMult = m; save(); } });

        document.querySelectorAll('.seg button').forEach(function (b) {
            b.addEventListener('click', function () { S.spinsN = parseInt(b.dataset.n, 10); $('spinsN').value = S.spinsN; syncSeg(); save(); });
        });
        $('spinsN').addEventListener('input', function () {
            var n = parseInt(this.value, 10);
            if (n >= 1) { S.spinsN = Math.min(n, MAX_SPINS); syncSeg(); save(); }
            this.parentNode.classList.remove('error');
        });

        ['tableMin', 'tableMax', 'startCash', 'addAmt'].forEach(function (id) {
            $(id).addEventListener('change', applySettings);
            $(id).addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); closeSettings(); } });
        });
        $('animate').addEventListener('change', applySettings);

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && !$('settings').hidden) { closeSettings(); return; }
            var t = e.target, typing = /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(t.tagName);
            if (typing || e.metaKey || e.ctrlKey || e.altKey || !$('settings').hidden) return;
            if (e.code === 'Space') { e.preventDefault(); spin(); }
            else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); if (!busy) newSession(); }
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); S.pick = e.key === 'ArrowLeft' ? 'red' : 'black'; renderStack(); save(); }
        });
    }

    init();
})();
