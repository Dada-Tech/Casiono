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
    var STEP = 360 / E.POCKETS.length; // degrees per pocket; set again when the wheel type changes
    var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Amounts in cents. start = chips on the table; chequing and savings = the bank accounts behind them.
    var DEFAULT_SETTINGS = { min: 500, max: 500000, start: 100000, chequing: 100000, savings: 2000000, wheel: 'american', animate: true };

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
    function cleanNumber(v, decimals) {
        v = String(v);
        // whole numbers only: a pasted "4.99" becomes "4", not "499"
        if (!decimals && v.indexOf('.') !== -1) v = v.slice(0, v.indexOf('.'));
        v = v.replace(decimals ? /[^\d.]/g : /\D/g, '');
        if (decimals) {
            var i = v.indexOf('.');
            if (i !== -1) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, '').slice(0, decimals);
        }
        return v;
    }
    // onDot: for whole-number fields, called when someone types a decimal point (which is refused)
    function numericOnly(input, decimals, onDot) {
        if (!decimals) {
            // Typing "4.99" gives 4: the dot is refused, and so are the cents digits typed right after it.
            var cents = false;
            input.addEventListener('beforeinput', function (e) {
                if (e.inputType === 'insertText' && e.data === '.') {
                    e.preventDefault(); cents = true;
                    if (onDot) onDot();
                } else if (e.data && e.data.indexOf('.') !== -1) {
                    // several characters at once (paste, autofill): let it in; cleanNumber cuts it at the dot
                    cents = false;
                    if (onDot) onDot();
                } else if (cents && e.inputType === 'insertText' && /^\d+$/.test(e.data || '')) {
                    e.preventDefault();
                } else cents = false;
            });
            input.addEventListener('blur', function () { cents = false; });
        }
        input.addEventListener('input', function () {
            var v = input.value, c = cleanNumber(v, decimals);
            if (c === v) return;
            var pos = input.selectionStart, keep = cleanNumber(v.slice(0, pos), decimals).length;
            input.value = c;
            try { input.setSelectionRange(keep, keep); } catch (e) {}
        });
    }
    // A bet the table will take: whole dollars, inside the min and max.
    function tableBet(c) { return E.clamp(Math.round(c / 100) * 100, { min: S.settings.min, max: S.settings.max }); }
    function dollarsField(c) { return (c / 100).toFixed(c % 100 ? 2 : 0); }

    // ---------- state ----------
    function fresh(settings) {
        var st = settings || Object.assign({}, DEFAULT_SETTINGS);
        return {
            settings: st, pick: 'red', onWin: 'min', onLoss: '2', winMult: 1.5, lossMult: 3, spinsN: 1,
            state: { bankroll: st.start, bet: st.min, spin: 0 },
            bank: { chequing: st.chequing, savings: st.savings },
            history: [], wheelAngle: 0, lastIndex: null
        };
    }
    function load() {
        try {
            var s = JSON.parse(localStorage.getItem(KEY));
            if (s && s.state && s.settings) migrate(s);
            if (s && s.state && s.settings && validSave(s)) return s;
        } catch (e) { /* fall through */ }
        return null;
    }
    // Saves from before the bank existed: give them the default accounts and drop the old "add money" rows.
    function migrate(s) {
        var st = s.settings;
        if (!E.WHEELS[st.wheel]) st.wheel = 'american';
        if (st.chequing === undefined) st.chequing = DEFAULT_SETTINGS.chequing;
        if (st.savings === undefined) st.savings = DEFAULT_SETTINGS.savings;
        delete st.add;
        // bets are whole dollars now
        if (typeof st.min === 'number') st.min = Math.max(100, Math.ceil(st.min / 100) * 100);
        if (typeof st.max === 'number') st.max = Math.max(st.min, Math.floor(st.max / 100) * 100);
        if (s.state && typeof s.state.bet === 'number') s.state.bet = Math.max(100, Math.round(s.state.bet / 100) * 100);
        if (!s.bank) s.bank = { chequing: st.chequing, savings: st.savings };
        delete s.ledger; // bank history was removed
        if (Array.isArray(s.history)) s.history = s.history.filter(function (r) { return r.type !== 'deposit'; });
    }
    // A saved session is only used if every amount in it is sane; otherwise start fresh.
    function validSave(s) {
        var cents = function (v, allowZero) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v && (allowZero ? v >= 0 : v > 0); };
        var st = s.settings;
        if (!cents(s.state.bankroll, true) || !cents(s.state.bet) || !cents(st.min) || !cents(st.max) ||
            !cents(st.start) || !cents(st.chequing, true) || !cents(st.savings, true) || st.min > st.max ||
            !cents(s.bank.chequing, true) || !cents(s.bank.savings, true) ||
            !Array.isArray(s.history)) return false;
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
        var pockets = E.wheel(S.settings.wheel).pockets;
        STEP = 360 / pockets.length;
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
        pockets.forEach(function (p, i) {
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

    // ---------- sound (generated with Web Audio; no files) ----------
    var soundOn = false, actx = null, noiseBuf = null;
    // Every visit starts muted, whatever you chose last time, so the page never makes sound you didn't just ask for.
    // (Older versions saved the choice; clear it.)
    try { localStorage.removeItem('casiono-sound'); } catch (e) {}
    function audio() {
        if (!actx) {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            actx = new AC();
            noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
            var d = noiseBuf.getChannelData(0);
            for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        if (actx.state === 'suspended') actx.resume();
        return actx;
    }
    // A short filtered noise burst: a ball click on a fret.
    function click(at, freq, vol, len) {
        var c = actx, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
        src.buffer = noiseBuf;
        f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 6;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(vol, at + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, at + len);
        src.connect(f).connect(g).connect(c.destination);
        src.start(at, Math.random() * 0.5, len + 0.02);
    }
    function tone(at, freq, vol, len, type, endFreq) {
        var c = actx, o = c.createOscillator(), g = c.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, at);
        if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, at + len);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, at + len);
        o.connect(g).connect(c.destination);
        o.start(at); o.stop(at + len + 0.05);
    }
    // One spin's worth of sound, however many spins the run covers: the ball rolling, then
    // clicking across the frets ever more slowly as it drops in, then landing.
    function spinSound(ms) {
        if (!soundOn || !audio()) return;
        var t0 = actx.currentTime + 0.03, dur = ms / 1000;
        if (dur > 0) {
            // rolling: quiet low rumble while the ball rides the track
            var roll = actx.createBufferSource(), lp = actx.createBiquadFilter(), g = actx.createGain();
            roll.buffer = noiseBuf; roll.loop = true;
            lp.type = 'lowpass'; lp.frequency.value = 700;
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.15);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.6);
            roll.connect(lp).connect(g).connect(actx.destination);
            roll.start(t0); roll.stop(t0 + dur * 0.62);
            // fret clicks, spreading out as the wheel slows
            var t = dur * 0.5, gap = 0.045;
            while (t < dur * 0.93) {
                click(t0 + t, 2600 + Math.random() * 900, 0.12 + Math.random() * 0.05, 0.03);
                t += gap; gap *= 1.11;
            }
        }
        click(t0 + dur, 1500, 0.22, 0.06);        // the ball drops into its pocket
        click(t0 + dur + 0.07, 1800, 0.08, 0.04);  // and settles
    }
    function resultSound(won) {
        if (!soundOn || !audio()) return;
        var t = actx.currentTime + 0.12;
        if (won) { tone(t, 660, 0.09, 0.22, 'triangle'); tone(t + 0.11, 990, 0.08, 0.32, 'triangle'); }
        else tone(t, 150, 0.12, 0.22, 'sine', 80);
    }
    // A chip landing on the stack: two quick clay clacks.
    // Picking red or black: a playing card snapped down on the felt (a soft swish, then a light slap).
    function cardSound() {
        if (!soundOn || !audio()) return;
        var c = actx, t = c.currentTime + 0.01;
        var src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
        src.buffer = noiseBuf;
        f.type = 'bandpass'; f.Q.value = 1.2;
        f.frequency.setValueAtTime(5000, t); f.frequency.exponentialRampToValueAtTime(1800, t + 0.06);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.08, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
        src.connect(f).connect(g).connect(c.destination);
        src.start(t, Math.random() * 0.5, 0.09);
        click(t + 0.055, 1100, 0.12, 0.035);
    }
    function chipSound() {
        if (!soundOn || !audio()) return;
        var t = actx.currentTime + 0.01;
        click(t, 3200, 0.16, 0.025);
        click(t + 0.045, 2700, 0.1, 0.03);
    }
    // Adding money: a cash-register "cha-ching" (drawer clunk, then a bright two-note bell).
    function cashSound() {
        if (!soundOn || !audio()) return;
        var t = actx.currentTime + 0.01;
        click(t, 900, 0.18, 0.05);
        click(t + 0.03, 1400, 0.1, 0.04);
        [[t + 0.09, 1568], [t + 0.2, 2093]].forEach(function (n) {
            tone(n[0], n[1], 0.08, 0.5, 'triangle');
            tone(n[0], n[1] * 2.76, 0.025, 0.25, 'sine'); // metallic overtone
        });
    }
    function renderSound() {
        var b = $('soundBtn');
        b.setAttribute('aria-pressed', soundOn);
        b.setAttribute('aria-label', soundOn ? 'Sound on' : 'Sound off');
        b.title = soundOn ? 'Mute (M)' : 'Click to unmute';
        $('soundKey').hidden = !soundOn; // the M hint only shows while sound is on, since M only mutes
    }
    function toggleSound() {
        soundOn = !soundOn;
        renderSound();
        if (soundOn) audio(); // unlock audio on this click so the first spin isn't silent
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
            onWin: ruleFor(S.onWin, winMult), onLoss: ruleFor(S.onLoss, lossMult), wheel: S.settings.wheel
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

        spinSound(duration);
        animateTo(last.pocketIndex, duration).then(function () {
            resultSound(last.result === 'win');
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
            '<span class="' + (won ? 'win' : 'loss') + '">' + (won ? 'You win ' + fmt(last.change) : 'You lose ' + fmt(-last.change)) + '</span>' +
            (last.partage ? ' <span class="partage">La Partage: half your bet came back.</span>' : '');
    }

    // ---------- the bank: savings -> chequing -> chips on the table, and back ----------
    // Money is never created: it only moves between savings, chequing and the table.
    function bankSay(text, warn) {
        var m = $('bankMsg');
        m.textContent = text || '';
        m.className = 'dock-msg' + (warn ? ' warn' : '');
    }
    // Reads an amount field; anything empty, zero or over what's available is refused.
    function readAmount(id, available, sourceName, talk) {
        talk = talk || bankSay;
        var input = $(id), c = parseMoney(input.value);
        var bad = !(c > 0) || c > available;
        input.parentNode.classList.toggle('error', bad);
        input.setAttribute('aria-invalid', bad);
        if (!bad) return c;
        if (!(parseMoney(input.value) > 0)) talk('Enter an amount above $0.', true);
        else if (!(available > 0)) talk('Your ' + sourceName + ' is empty.', true);
        else talk('You only have ' + fmt(available) + ' in your ' + sourceName + '.', true);
        return null;
    }
    function moveToChequing() {
        if (busy) { bankSay('Wait for the wheel to stop.', true); return; }
        var amt = readAmount('moveAmt', S.bank.savings, 'emergency savings');
        if (amt === null) return;
        // Only ask when this move empties your emergency savings.
        if (amt === S.bank.savings && !confirm('That\'s the last of your funds 😭 Move anyway?')) return;
        S.bank.savings -= amt;
        S.bank.chequing += amt;
        $('moveAmt').value = '';
        bankSay('Moved ' + fmt(amt) + ' from emergency savings to chequing.');
        renderAll(); save();
    }
    function buyChips() {
        if (busy) { bankSay('Wait for the wheel to stop.', true); return; }
        var amt = readAmount('buyAmt', S.bank.chequing, 'chequing account');
        if (amt === null) return;
        S.bank.chequing -= amt;
        S.state.bankroll += amt;
        $('buyAmt').value = '';
        bankSay('Bought ' + fmt(amt) + ' in chips.');
        cashSound();
        renderAll(); save();
    }
    function cashSay(text, warn) {
        var m = $('cashMsg');
        m.textContent = text || '';
        m.className = 'dock-msg' + (warn ? ' warn' : '');
    }
    function cashOut() {
        if (busy) { cashSay('Wait for the wheel to stop.', true); return; }
        var amt = readAmount('cashAmt', S.state.bankroll, 'bankroll', cashSay);
        if (amt === null) return;
        S.state.bankroll -= amt;
        S.bank.chequing += amt;
        $('cashAmt').value = '';
        cashSay('Cashed out ' + fmt(amt) + ' to chequing.');
        cashSound();
        renderAll(); save();
    }
    // The button on the "you're out" panel takes you to the right field: buy chips if chequing has money,
    // otherwise move some from emergency savings. You pick the amount.
    function bustedAction() {
        var id = S.bank.chequing > 0 ? 'buyAmt' : S.bank.savings > 0 ? 'moveAmt' : null;
        if (!id) return;
        $(id).scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
        $(id).focus({ preventScroll: true });
        bankSay(id === 'buyAmt' ? 'How much in chips?' : 'How much should move to chequing?');
    }

    function newSession() {
        var changed = S.history.length || S.state.bankroll !== S.settings.start ||
            S.bank.chequing !== S.settings.chequing || S.bank.savings !== S.settings.savings;
        if (changed && !confirm('Reset? This resets your bankroll, accounts, and history.')) return;
        var keep = { pick: S.pick, onWin: S.onWin, onLoss: S.onLoss, winMult: S.winMult, lossMult: S.lossMult, spinsN: S.spinsN };
        S = Object.assign(fresh(S.settings), keep);
        if (table) table.clearData();
        $('result').textContent = 'Place a bet and spin.';
        $('moveAmt').value = ''; $('buyAmt').value = ''; $('cashAmt').value = '';
        ['moveAmt', 'buyAmt', 'cashAmt'].forEach(function (id) { $(id).parentNode.classList.remove('error'); });
        bankSay(''); cashSay('');
        say('Your bankroll and accounts have been reset.');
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
        var spins = 0, wins = 0, net = 0, run = 0, longest = 0;
        var peak = null, low = null;
        // bankroll before the first row we still have
        var first = S.history[0];
        var bank = first ? first.bankroll - first.change : S.state.bankroll;
        peak = low = bank;
        S.history.forEach(function (r) {
            spins++; net += r.change;
            if (r.result === 'win') { wins++; run = 0; } else { run++; longest = Math.max(longest, run); }
            peak = Math.max(peak, r.bankroll); low = Math.min(low, r.bankroll);
        });
        return { spins: spins, wins: wins, losses: spins - wins, longest: longest, net: net, peak: peak, low: low };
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

        // Out of money: the bankroll can't cover even the table minimum. Spinning is off until you add money.
        var busted = S.state.bankroll < S.settings.min;
        $('spinBtn').disabled = busy || busted;
        $('rail').classList.toggle('busted', busted);
        $('busted').hidden = !busted;
        if (busted) {
            var b = S.bank, bt = $('bustedAdd');
            bt.hidden = !(b.chequing > 0 || b.savings > 0);
            if (b.chequing > 0) {
                $('bustedText').textContent = 'You\'re out. ' + fmt(S.state.bankroll) + ' is below the ' + fmt(S.settings.min) + ' table minimum.';
                bt.textContent = 'Buy chips';
            } else if (b.savings > 0) {
                $('bustedText').textContent = 'You\'re out, and chequing is empty. Your emergency savings isn\'t.';
                bt.textContent = 'Move from emergency savings';
            } else {
                $('bustedText').textContent = 'Emergency savings: $0. Chequing: $0. The house thanks you.';
            }
        }
        renderBank();

        $('recent').innerHTML = S.history.slice(-14).reverse().map(function (r) {
            return '<li class="p-' + r.color + '" title="Spin ' + r.spin + '">' + r.pocket + '</li>';
        }).join('');

        var count = S.history.length;
        $('histSub').textContent = count ? plural(count, 'spin') + ', newest first. Sort by any column or filter from the header.' : 'Every spin this session.';
        var wasHidden = $('historyTable').hidden;
        $('histEmpty').hidden = count > 0;
        $('historyTable').hidden = count === 0;
        // Tabulator can't measure a hidden table, so redraw it the moment it appears
        if (table && wasHidden && count > 0) table.redraw(true);
    }

    function renderBank() {
        $('savingsAmt').textContent = fmt(S.bank.savings);
        $('chequingAmt').textContent = fmt(S.bank.chequing);
        $('netWorth').textContent = fmt(S.bank.savings + S.bank.chequing + S.state.bankroll);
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
        $('startChequing').value = dollarsField(S.settings.chequing);
        $('startSavings').value = dollarsField(S.settings.savings);
        $('animate').checked = S.settings.animate;
        renderWheelChoice();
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
            columns: [
                { title: '#', field: 'seq', sorter: 'number', visible: false, download: false },
                { title: 'Spin', field: 'spin', sorter: 'number', width: 80, headerFilter: 'input', headerFilterPlaceholder: 'Find' },
                {
                    title: 'Pocket', field: 'pocket', width: 100, headerFilter: 'list',
                    headerFilterParams: { values: { '': 'Any', red: 'Red', black: 'Black', green: 'Green' } },
                    headerFilterFunc: function (h, v, row) { return !h || row.color === h; },
                    formatter: function (c) {
                        var d = c.getRow().getData();
                        return '<span class="pocket-tag p-' + d.color + '">' + esc(d.pocket) + '</span>';
                    },
                    accessorDownload: function (v, d) { return v + ' ' + d.color; }
                },
                { title: 'Bet on', field: 'pick', width: 90, formatter: function (c) { var v = c.getValue(); return v ? v[0].toUpperCase() + v.slice(1) : ''; } },
                moneyCol('Bet', 'bet'),
                {
                    title: 'Result', field: 'result', width: 110, headerFilter: 'list',
                    headerFilterParams: { values: { '': 'Any', win: 'Win', loss: 'Loss' } },
                    headerFilterFunc: function (h, v, row) { return !h || row.result === h; },
                    formatter: function (c) {
                        var d = c.getRow().getData();
                        return '<span class="tag ' + d.result + '">' + (d.result === 'win' ? 'Win' : d.partage ? 'Half back' : 'Loss') + '</span>';
                    },
                    accessorDownload: function (v, d) { return d.partage ? 'loss (half back)' : v; }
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
        [['tableMin', 'min'], ['tableMax', 'max'], ['startCash', 'start'], ['startChequing', 'chequing', true], ['startSavings', 'savings', true]].forEach(function (p) {
            var c = parseMoney($(p[0]).value), ok = p[2] ? c >= 0 : c > 0;
            $(p[0]).parentNode.classList.toggle('error', !ok);
            if (!ok) bad = true;
            vals[p[1]] = c;
        });
        var msg = $('settingsMsg');
        if (bad) { msg.textContent = 'The bets and bankroll need to be above $0, and the accounts at $0 or more.'; msg.className = 'dock-msg warn'; return false; }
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

    // Why each wheel wins as often as it does, shown under the choice in Table settings.
    var WHEEL_WHY = {
        american: '38 pockets: 18 red, 18 black and 2 green (0 and 00). Red or black wins 18 of every 38 spins, 47.37%. ' +
            'The two green pockets are how the house wins: on average you lose 5.26% of everything you bet.',
        european: '37 pockets: 18 red, 18 black and 1 green (0). Red or black wins 18 of every 37 spins, 48.65%. ' +
            'With one green pocket instead of two, the house edge drops to 2.70%.',
        french: 'The same 37-pocket wheel as European, so red or black still wins 48.65% of spins. ' +
            'The difference is La Partage: when the ball lands on 0, you get half your bet back. That halves the house edge to 1.35%.'
    };
    function renderWheelChoice() {
        var w = S.settings.wheel;
        document.querySelectorAll('input[name="wheel"]').forEach(function (r) { r.checked = r.value === w; });
        $('wheelWhy').textContent = WHEEL_WHY[w];
    }
    function setWheel(type) {
        if (busy || !E.WHEELS[type] || type === S.settings.wheel) { renderWheelChoice(); return; }
        S.settings.wheel = type;
        S.lastIndex = null; S.wheelAngle = 0; // the old ball position belongs to the old wheel
        buildWheel(); placeAtRest(); renderWheelChoice(); renderAll(); save();
    }

    function restoreDefaults() {
        var wheelChanged = S.settings.wheel !== DEFAULT_SETTINGS.wheel;
        Object.assign(S.settings, DEFAULT_SETTINGS);
        if (wheelChanged) { S.lastIndex = null; S.wheelAngle = 0; buildWheel(); placeAtRest(); }
        syncInputs();
        document.querySelectorAll('#settings .field').forEach(function (f) { f.classList.remove('error'); });
        renderAll(); save();
        var msg = $('settingsMsg');
        msg.textContent = 'Defaults restored. Reset (R) to start over with them.';
        msg.className = 'dock-msg';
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

        // Number-only fields: strip anything that isn't a digit (or one decimal point, 2 places) as it's typed or pasted.
        // Registered before the fields' own input handlers so they always see a clean value.
        // Chips are whole dollars, so every money field takes whole dollars only.
        var WHOLE = 'Roulette chips are whole dollars, so amounts are too.';
        numericOnly($('bet'), 0, function () { say(WHOLE, true); });
        ['moveAmt', 'buyAmt'].forEach(function (id) { numericOnly($(id), 0, function () { bankSay(WHOLE, true); }); });
        numericOnly($('cashAmt'), 0, function () { cashSay(WHOLE, true); });
        ['tableMin', 'tableMax', 'startCash', 'startChequing', 'startSavings'].forEach(function (id) {
            numericOnly($(id), 0, function () { $('settingsMsg').textContent = WHOLE; $('settingsMsg').className = 'dock-msg warn'; });
        });
        ['winMult', 'lossMult'].forEach(function (id) { numericOnly($(id), 3); });
        numericOnly($('spinsN'), 0);

        $('dock').addEventListener('submit', function (e) { e.preventDefault(); spin(); });
        $('moveBtn').addEventListener('click', function () { moveToChequing(false); });
        $('buyBtn').addEventListener('click', function () { buyChips(false); });
        $('cashBtn').addEventListener('click', cashOut);
        [['moveAmt', 'moveBtn'], ['buyAmt', 'buyBtn'], ['cashAmt', 'cashBtn']].forEach(function (p) {
            $(p[0]).addEventListener('input', function () { this.parentNode.classList.remove('error'); this.removeAttribute('aria-invalid'); });
            $(p[0]).addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $(p[1]).click(); } });
        });
        $('bustedAdd').addEventListener('click', bustedAction);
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
            b.addEventListener('click', function () { S.pick = b.dataset.pick; cardSound(); renderStack(); save(); });
        });
        document.querySelectorAll('.chips .chip').forEach(function (c) {
            c.addEventListener('click', function () {
                var cur = parseMoney($('bet').value), want = (cur > 0 ? cur : 0) + parseInt(c.dataset.chip, 10);
                S.state.bet = tableBet(want);
                if (want > S.settings.max) say('The table max is ' + fmt(S.settings.max) + '.');
                chipSound();
                renderBet(); save();
            });
        });
        document.querySelectorAll('[data-bet]').forEach(function (b) {
            b.addEventListener('click', function () {
                var cur = parseMoney($('bet').value);
                if (!(cur > 0)) cur = S.settings.min;
                var kind = b.dataset.bet;
                var want = kind === 'min' ? S.settings.min : kind === 'half' ? Math.floor(cur / 200) * 100 : cur * 2;
                S.state.bet = tableBet(want);
                if (want > S.settings.max) say('The table max is ' + fmt(S.settings.max) + '.');
                else if (want < S.settings.min) say('The table min is ' + fmt(S.settings.min) + '.');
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

        ['tableMin', 'tableMax', 'startCash', 'startChequing', 'startSavings'].forEach(function (id) {
            $(id).addEventListener('change', applySettings);
            $(id).addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); closeSettings(); } });
        });
        $('animate').addEventListener('change', applySettings);
        $('restoreDefaults').addEventListener('click', restoreDefaults);
        document.querySelectorAll('input[name="wheel"]').forEach(function (r) {
            r.addEventListener('change', function () { if (r.checked) setWheel(r.value); });
        });
        $('soundBtn').addEventListener('click', toggleSound);
        renderSound();

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && !$('settings').hidden) { closeSettings(); return; }
            var t = e.target, typing = /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(t.tagName);
            if (typing || e.metaKey || e.ctrlKey || e.altKey || !$('settings').hidden) return;
            if (e.code === 'Space') { e.preventDefault(); spin(); }
            // M only mutes. Turning sound on takes a click, so a stray keypress never starts sound.
            else if (e.key === 'm' || e.key === 'M') { e.preventDefault(); if (soundOn) toggleSound(); }
            else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); if (!busy) newSession(); }
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); S.pick = e.key === 'ArrowLeft' ? 'red' : 'black'; cardSound(); renderStack(); save(); }
        });
    }

    init();
})();
