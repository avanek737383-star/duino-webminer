/**
 * Optimized Duino-Coin web miner worker (v4.8) ? Tailscale Proxy & Direct WSS Bridge.
 *
 * Transport priority:
 *   1. Local Tailscale WebSocket proxy: ws://<nuc>:8095/ws -> forwards to server.duinocoin.com/ws
 *      Bypasses school Wi-Fi blocks, captive portal firewalls, and deep-packet inspection
 *      via the encrypted Tailscale WireGuard tunnel with ultra-low latency (<40ms).
 *   2. Direct WSS bridge: wss://server.duinocoin.com/ws -> pool DUCO-S1 line protocol.
 *
 * Hashing improvements:
 * - Optimized SHA1 (sha1-qx7m.js) with Uint8Array I/O ? zero string allocation
 * - writeDigits: nonce digits written directly into the buffer up to 8 digits
 * - Rolling compute-time hashrate, reported live every 2s while mining
 * - Robust automatic reconnection on network drops
 */

try {
    importScripts('sha1-qx7m.js');
} catch(e) {
    const msg = 'sha1-qx7m.js failed to load (' + e.message + ')';
    console.error('[worker] CRITICAL: ' + msg);
    postMessage('FatalError,' + msg);
    throw e;
}

if (typeof self.SHA1 === 'undefined' || typeof self.SHA1.Context !== 'function') {
    const msg = 'SHA1.Context not available after importScripts';
    console.error('[worker] CRITICAL: ' + msg);
    postMessage('FatalError,' + msg);
    throw new Error(msg);
}

const MINER_VERSION = 'Official Web Miner 4.5';
const DEFAULT_WSS_URL = 'wss://server.duinocoin.com/ws';
const WSS_OPEN_TIMEOUT_MS = 8000;
const HASHRATE_REPORT_MS = 2000;

function getTime() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/**
 * Write decimal digits of num into buf at offset without string allocations.
 */
function writeDigits(buf, offset, num) {
    if (num < 10) {
        buf[offset] = 48 + num;
        return offset + 1;
    }
    if (num < 100) {
        buf[offset] = 48 + ((num / 10) | 0);
        buf[offset + 1] = 48 + (num % 10);
        return offset + 2;
    }
    if (num < 1000) {
        buf[offset] = 48 + ((num / 100) | 0);
        buf[offset + 1] = 48 + (((num / 10) | 0) % 10);
        buf[offset + 2] = 48 + (num % 10);
        return offset + 3;
    }
    if (num < 10000) {
        buf[offset] = 48 + ((num / 1000) | 0);
        buf[offset + 1] = 48 + (((num / 100) | 0) % 10);
        buf[offset + 2] = 48 + (((num / 10) | 0) % 10);
        buf[offset + 3] = 48 + (num % 10);
        return offset + 4;
    }
    if (num < 100000) {
        buf[offset] = 48 + ((num / 10000) | 0);
        buf[offset + 1] = 48 + (((num / 1000) | 0) % 10);
        buf[offset + 2] = 48 + (((num / 100) | 0) % 10);
        buf[offset + 3] = 48 + (((num / 10) | 0) % 10);
        buf[offset + 4] = 48 + (num % 10);
        return offset + 5;
    }
    if (num < 1000000) {
        buf[offset] = 48 + ((num / 100000) | 0);
        buf[offset + 1] = 48 + (((num / 10000) | 0) % 10);
        buf[offset + 2] = 48 + (((num / 1000) | 0) % 10);
        buf[offset + 3] = 48 + (((num / 100) | 0) % 10);
        buf[offset + 4] = 48 + (((num / 10) | 0) % 10);
        buf[offset + 5] = 48 + (num % 10);
        return offset + 6;
    }
    if (num < 10000000) {
        buf[offset] = 48 + ((num / 1000000) | 0);
        buf[offset + 1] = 48 + (((num / 100000) | 0) % 10);
        buf[offset + 2] = 48 + (((num / 10000) | 0) % 10);
        buf[offset + 3] = 48 + (((num / 1000) | 0) % 10);
        buf[offset + 4] = 48 + (((num / 100) | 0) % 10);
        buf[offset + 5] = 48 + (((num / 10) | 0) % 10);
        buf[offset + 6] = 48 + (num % 10);
        return offset + 7;
    }
    if (num < 100000000) {
        buf[offset] = 48 + ((num / 10000000) | 0);
        buf[offset + 1] = 48 + (((num / 1000000) | 0) % 10);
        buf[offset + 2] = 48 + (((num / 100000) | 0) % 10);
        buf[offset + 3] = 48 + (((num / 10000) | 0) % 10);
        buf[offset + 4] = 48 + (((num / 1000) | 0) % 10);
        buf[offset + 5] = 48 + (((num / 100) | 0) % 10);
        buf[offset + 6] = 48 + (((num / 10) | 0) % 10);
        buf[offset + 7] = 48 + (num % 10);
        return offset + 8;
    }
    const s = String(num);
    for (let i = 0; i < s.length; i++) buf[offset + i] = s.charCodeAt(i);
    return offset + s.length;
}

function hexToHashWords(hex) {
    const words = new Int32Array(5);
    for (let i = 0; i < 5; i++) {
        words[i] = parseInt(hex.substring(i * 8, i * 8 + 8), 16);
    }
    return words;
}

function stringToBytes(str) {
    const bytes = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 0xFF;
    return bytes;
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

onmessage = function (event) {
    if (!event.data.startsWith('Start')) return;

    const parts = event.data.split(',');
    const username = parts[1];
    const rigid = parts[2] || 'iPhone';
    const workerVer = parts[3];
    const wallet_id = parts[4];
    const miner_key = parts[5] || '';
    const threadCount = Math.max(1, parseInt(parts[6], 10) || 1);
    const proxyWs = parts[7] || '';

    const sha1 = new self.SHA1.Context();

    // Candidate WSS endpoints: try Tailscale local proxy first, then direct bridge
    const wssCandidates = [];
    if (proxyWs) {
        wssCandidates.push({ url: proxyWs, name: 'Tailscale Proxy' });
    }
    wssCandidates.push({ url: DEFAULT_WSS_URL, name: 'Direct WSS Bridge' });

    let msgBuf = new Uint8Array(64);
    let prefixLen = 0;

    let totalHashes = 0;
    let totalMiningMs = 0;
    let lastRtt = 0;
    let lastDiff = 0;

    function log(msg) {
        console.log(`${getTime()} | CPU${workerVer}: ${msg}`);
    }

    function rollingHashrate() {
        if (totalMiningMs < 1) return 0;
        return totalHashes / (totalMiningMs / 1000);
    }

    function reportHashrate(extraMs) {
        const computeMs = totalMiningMs + (extraMs || 0);
        if (computeMs < 1) return;
        const h = totalHashes / (computeMs / 1000);
        postMessage(`UpdateHashrate,${(computeMs / 1000).toFixed(3)},${h.toFixed(2)},${workerVer}`);
    }

    function reportPing() {
        postMessage(`UpdateLog,,${Math.round(lastRtt * 10)},0`);
    }

    function sendLog(text) {
        postMessage(`UpdateLog,${getTime()} | CPU${workerVer}: ${text}<br>,${Math.round(lastRtt * 10)},0`);
    }

    function mineShare(prefix, expectedHex, difficulty) {
        const prefixBytes = stringToBytes(prefix);
        prefixLen = prefixBytes.length;
        if (msgBuf.length < prefixLen + 12) msgBuf = new Uint8Array(prefixLen + 12);
        msgBuf.set(prefixBytes, 0);
        const expectedH = hexToHashWords(expectedHex);

        const mineStart = performance.now();
        let lastReport = mineStart;
        const maxResult = difficulty * 100;

        for (let result = 0; result < maxResult; result++) {
            const msgLen = writeDigits(msgBuf, prefixLen, result);
            totalHashes++;

            if (sha1.hashShortCompare(msgBuf, msgLen, expectedH)) {
                return { nonce: result, computeMs: performance.now() - mineStart };
            }

            if ((totalHashes & 0x3FF) === 0) {
                const now = performance.now();
                if (now - lastReport >= HASHRATE_REPORT_MS) {
                    lastReport = now;
                    reportHashrate(now - mineStart);
                    reportPing();
                }
            }
        }

        return { nonce: -1, computeMs: performance.now() - mineStart };
    }

    let jobSentAt = 0;

    function requestWssJob(ws) {
        jobSentAt = performance.now();
        ws.send(`JOB,${username},LOW,${miner_key},`);
    }

    function wssSession(targetUrl, targetName) {
        return new Promise((resolve) => {
            let settled = false;
            let ws = null;
            const finish = (ended) => {
                if (settled) return;
                settled = true;
                if (ws) {
                    try { ws.close(1000, 'session end'); } catch (e) {}
                }
                resolve(ended);
            };

            try {
                ws = new WebSocket(targetUrl);
            } catch (e) {
                return finish(false);
            }

            const openTimeout = setTimeout(() => finish(false), WSS_OPEN_TIMEOUT_MS);

            ws.onopen = function () {
                clearTimeout(openTimeout);
                log(`Connected via ${targetName}`);
                sendLog(`Connected via ${targetName}`);
            };

            ws.onmessage = function (event) {
                const msg = String(event.data).trim();
                const parts = msg.split(',');

                // Version greeting (e.g. "4.0")
                if (parts.length === 1 && parts[0].length <= 10 && !isNaN(parseFloat(parts[0]))) {
                    log('Pool greeting: ' + msg);
                    requestWssJob(ws);
                    return;
                }

                // Job packet: prefix, expected, difficulty
                if (parts.length === 3 && parts[0].length === 40 && parts[1].length === 40) {
                    lastRtt = performance.now() - jobSentAt;
                    const difficulty = parseInt(parts[2], 10);
                    lastDiff = difficulty;
                    postMessage(`UpdateDiff,${difficulty},${workerVer}`);

                    const m = mineShare(parts[0], parts[1], difficulty);
                    totalMiningMs += m.computeMs;

                    if (m.nonce < 0) {
                        log(`No nonce found below ${difficulty * 100} ? requesting next job`);
                        requestWssJob(ws);
                        return;
                    }

                    ws.send(`${m.nonce},${rollingHashrate().toFixed(2)},${MINER_VERSION},${rigid},,${wallet_id}`);
                    return;
                }

                // Share feedback
                if (parts[0] === 'GOOD') {
                    postMessage('GoodShare');
                    sendLog(`Share accepted at diff ${lastDiff} (${(rollingHashrate() / 1e6).toFixed(2)} MH/s)`);
                    requestWssJob(ws);
                    return;
                }
                if (parts[0] === 'BAD') {
                    postMessage('BadShare');
                    const reason = parts[1] ? ` (${parts[1]})` : '';
                    if (lastDiff > 0) {
                        sendLog(`Share rejected at diff ${lastDiff}${reason}`);
                    } else {
                        sendLog(`Request rejected by pool${reason}`);
                    }
                    if (parts[1] && parts[1].toLowerCase().includes('key')) {
                        postMessage('Error,Invalid mining key');
                        finish(true);
                        return;
                    }
                    requestWssJob(ws);
                    return;
                }
                if (parts[0] === 'ERR') {
                    postMessage('BadShare');
                    sendLog('Stale share ? requesting new job');
                    requestWssJob(ws);
                    return;
                }

                if (msg.includes("doesn't exist")) {
                    log('User not found!');
                    postMessage('Error,User not found');
                    finish(true);
                    return;
                }
                if (msg.includes('Too many workers')) {
                    log('Too many workers connected');
                    postMessage('Error,Too many workers');
                    finish(true);
                    return;
                }

                log('Pool message: ' + msg.substring(0, 80));
            };

            ws.onclose = function () {
                clearTimeout(openTimeout);
                finish(false);
            };
            ws.onerror = function () {
                clearTimeout(openTimeout);
                finish(false);
            };
        });
    }

    (async function () {
        let attempts = 0;
        while (true) {
            attempts++;
            for (const target of wssCandidates) {
                log(`Connecting to ${target.name} (${target.url})`);
                const ended = await wssSession(target.url, target.name);
                if (ended) return; // permanent stop on auth or invalid account
                await sleep(1500);
            }
            if (attempts >= 2) {
                sendLog('Reconnecting to mining bridge?');
                await sleep(3000);
            }
        }
    })();
};
