// Dynamic year
const yearEl = document.getElementById("year");
if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
}

// Media & hardware capability preferences
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");

let prefersReducedMotion = reducedMotionQuery.matches;
let isFinePointer = finePointerQuery.matches;

const conn = navigator.connection || null;
const saveData = Boolean(conn && conn.saveData);
const lowSpecDevice = Boolean(
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) ||
    (navigator.deviceMemory && navigator.deviceMemory <= 2)
);

// Quality tiers for adaptive performance under realistic / throttled CPUs
// Tier 0: full (60fps, dpr<=2, full '+' grid)
// Tier 1: eco (30fps pacing, dpr=1, wider '+' grid)
// Tier 2: ondemand (static at idle; wakes only for active color transitions)
const TIERS = [
    { name: "full", maxDpr: 2, minFrameMs: 0, gridDesk: 88, gridMob: 64 },
    { name: "eco", maxDpr: 1, minFrameMs: 33, gridDesk: 116, gridMob: 92 },
    { name: "ondemand", maxDpr: 1, minFrameMs: 33, gridDesk: 128, gridMob: 100 },
];

// Palette tones for reactive crosshair / telemetry dot
const TONES = {
    default: [224, 178, 92],   // Burnished brass
    github: [216, 214, 207],   // Cool silver ivory
    linkedin: [241, 203, 128], // Radiant gold
    quidgest: [11, 132, 204],  // Quidgest cerulean
    sword: [240, 101, 106],    // Sword coral
    promptly: [58, 139, 116],  // Promptly teal
};

// Shared interactive state
const state = {
    pointerX: window.innerWidth * 0.5,
    pointerY: window.innerHeight * 0.38,
    smoothX: window.innerWidth * 0.5,
    smoothY: window.innerHeight * 0.38,
    pointerActive: false,
    tone: [...TONES.default],
    targetTone: [...TONES.default],
    intensity: 0.45,
    targetIntensity: 0.45,
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: 1,
    time: 0,
    tierIndex: saveData ? 2 : (lowSpecDevice ? 1 : 0),
    emaRenderMs: 0,
    slowStreak: 0,
};

// Telemetry DOM refs
const signalEl = document.getElementById("signal-state");
const coordsEl = document.getElementById("coords");
const rootStyle = document.documentElement.style;

function setSignal(label, toneKey = "default", active = false) {
    if (signalEl) {
        signalEl.textContent = label;
    }
    const rgb = TONES[toneKey] || TONES.default;
    state.targetTone = [rgb[0], rgb[1], rgb[2]];
    state.targetIntensity = active ? 0.92 : 0.45;
    rootStyle.setProperty("--signal-color", `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`);
    wakeLoop();
}

// ============================================================
// 1. Adaptive '+' Crosshair Grid Canvas
// ============================================================

const canvas = document.getElementById("stage");
const ctx = canvas ? canvas.getContext("2d", { alpha: true }) : null;

function currentTier() {
    return TIERS[state.tierIndex] || TIERS[0];
}

function applyCanvasSize(width, height) {
    if (!canvas || !ctx) return;
    const tier = currentTier();
    const dpr = Math.min(window.devicePixelRatio || 1, tier.maxDpr);

    state.width = width;
    state.height = height;
    state.dpr = dpr;

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function resizeCanvas() {
    if (!canvas || !ctx) return;
    const width = window.innerWidth;
    const height = window.innerHeight;

    // Ignore mobile browser URL-bar height jitter so background waves don't jump on scroll
    if (!isFinePointer && width === state.width && Math.abs(height - state.height) < 120) {
        return;
    }

    applyCanvasSize(width, height);

    if (prefersReducedMotion || state.tierIndex === 2) {
        drawFrame(state.time || 1.4);
    }
}

function hasActiveTransition() {
    const toneDelta =
        Math.abs(state.tone[0] - state.targetTone[0]) +
        Math.abs(state.tone[1] - state.targetTone[1]) +
        Math.abs(state.tone[2] - state.targetTone[2]) +
        Math.abs(state.intensity - state.targetIntensity) * 40;
    if (toneDelta > 0.6) return true;
    for (let i = 0; i < magneticItems.length; i += 1) {
        const m = magneticItems[i];
        if (Math.abs(m.tx - m.x) > 0.05 || Math.abs(m.ty - m.y) > 0.05) return true;
    }
    for (let i = 0; i < pathPhysics.length; i += 1) {
        const p = pathPhysics[i];
        if (Math.abs(p.tx - p.x) > 0.05 || Math.abs(p.ty - p.y) > 0.05 || Math.abs(p.trx - p.rx) > 0.05 || Math.abs(p.try - p.ry) > 0.05) {
            return true;
        }
    }
    return false;
}

function stepDownTier() {
    if (state.tierIndex >= TIERS.length - 1) return;
    state.tierIndex += 1;
    state.slowStreak = 0;
    applyCanvasSize(state.width, state.height);
    if (state.tierIndex === 2 && !hasActiveTransition()) {
        stopLoop();
        drawFrame(state.time || 1.4);
    }
}

// Batched '+' crosshair grid: 1 untinted stroke + up to 3 tinted alpha buckets (1–4 draw calls)
function drawDraftingGrid(r, g, b, tier) {
    const w = state.width;
    const h = state.height;
    const spacing = w < 640 ? tier.gridMob : tier.gridDesk;
    const cols = Math.ceil(w / spacing) + 1;
    const rows = Math.ceil(h / spacing) + 1;
    const offsetX = (w - (cols - 1) * spacing) * 0.5;
    const offsetY = (h - (rows - 1) * spacing) * 0.5;
    const spotRadius = Math.min(340, Math.max(200, w * 0.26));
    const spotR2 = spotRadius * spotRadius;
    const trackPointer = isFinePointer && state.pointerActive;

    const bucketLow = [];
    const bucketMid = [];
    const bucketHigh = [];

    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let row = 0; row < rows; row += 1) {
        const baseY = offsetY + row * spacing;
        const dy = baseY - state.smoothY;
        const dy2 = dy * dy;

        for (let col = 0; col < cols; col += 1) {
            const baseX = offsetX + col * spacing;
            let x = baseX;
            let y = baseY;
            let alpha = 0.115;
            let tinted = false;

            if (trackPointer) {
                const dx = baseX - state.smoothX;
                const d2 = dx * dx + dy2;
                if (d2 < spotR2) {
                    const dist = Math.sqrt(d2);
                    const influence = 1 - dist / spotRadius;
                    const push = influence * influence * 9;
                    const inv = dist > 0.001 ? 1 / dist : 0;
                    x += dx * inv * push;
                    y += dy * inv * push;
                    alpha += influence * 0.34 * state.intensity;
                    tinted = influence > 0.18;
                }
            }

            if (!tinted) {
                const arm = 2.25;
                ctx.moveTo(x - arm, y);
                ctx.lineTo(x + arm, y);
                ctx.moveTo(x, y - arm);
                ctx.lineTo(x, y + arm);
            } else if (alpha < 0.22) {
                bucketLow.push(x, y);
            } else if (alpha < 0.34) {
                bucketMid.push(x, y);
            } else {
                bucketHigh.push(x, y);
            }
        }
    }

    // Stroke all untinted '+' marks in a single draw call
    ctx.strokeStyle = "rgba(236, 234, 228, 0.115)";
    ctx.stroke();

    // Stroke tinted '+' marks near pointer in up to 3 batched alpha buckets
    const buckets = [
        [bucketLow, 0.18],
        [bucketMid, 0.28],
        [bucketHigh, 0.42],
    ];
    for (let bi = 0; bi < buckets.length; bi += 1) {
        const pts = buckets[bi][0];
        if (pts.length === 0) continue;
        ctx.beginPath();
        for (let pi = 0; pi < pts.length; pi += 2) {
            const x = pts[pi];
            const y = pts[pi + 1];
            ctx.moveTo(x - 3.5, y);
            ctx.lineTo(x + 3.5, y);
            ctx.moveTo(x, y - 3.5);
            ctx.lineTo(x, y + 3.5);
        }
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${buckets[bi][1]})`;
        ctx.stroke();
    }
}

function drawFrame() {
    if (!ctx) return;
    const tier = currentTier();
    ctx.clearRect(0, 0, state.width, state.height);

    const r = Math.round(state.tone[0]);
    const g = Math.round(state.tone[1]);
    const b = Math.round(state.tone[2]);

    drawDraftingGrid(r, g, b, tier);
}

// Animation Loop & Adaptive Governor
let rafId = null;
let lastTime = performance.now();
let lastRenderAt = 0;

function tick(now) {
    const tier = currentTier();
    if (tier.minFrameMs > 0 && now - lastRenderAt < tier.minFrameMs) {
        if (!document.hidden && !prefersReducedMotion) {
            rafId = requestAnimationFrame(tick);
        } else {
            rafId = null;
        }
        return;
    }

    const rawDtMs = now - lastTime;
    const dt = Math.min(0.05, Math.max(0.001, rawDtMs / 1000));
    lastTime = now;
    lastRenderAt = now;
    state.time += dt;

    // Smooth pointer lerp
    const pLerp = 1 - Math.exp(-dt * 8);
    state.smoothX += (state.pointerX - state.smoothX) * pLerp;
    state.smoothY += (state.pointerY - state.smoothY) * pLerp;

    // Smooth tone lerp
    const tLerp = 1 - Math.exp(-dt * 5.2);
    for (let i = 0; i < 3; i += 1) {
        state.tone[i] += (state.targetTone[i] - state.tone[i]) * tLerp;
    }
    state.intensity += (state.targetIntensity - state.intensity) * tLerp;

    updateMagnetics(dt);

    const t0 = performance.now();
    drawFrame(state.time);
    const renderMs = performance.now() - t0;

    state.emaRenderMs = state.emaRenderMs === 0 ? renderMs : state.emaRenderMs * 0.85 + renderMs * 0.15;

    // Adaptive tier step-down under sustained slow frames / heavy CPU throttling
    if (state.tierIndex === 0) {
        if (state.emaRenderMs > 16 || rawDtMs > 42) {
            state.slowStreak += 1;
            if (state.slowStreak >= 18) stepDownTier();
        } else {
            state.slowStreak = Math.max(0, state.slowStreak - 1);
        }
    } else if (state.tierIndex === 1) {
        if (state.emaRenderMs > 28 || rawDtMs > 75) {
            state.slowStreak += 1;
            if (state.slowStreak >= 18) stepDownTier();
        } else {
            state.slowStreak = Math.max(0, state.slowStreak - 1);
        }
    }

    // Tier 2 sleeps cleanly once active tone transitions settle
    if (state.tierIndex === 2 && !hasActiveTransition()) {
        rafId = null;
        return;
    }

    if (!document.hidden && !prefersReducedMotion) {
        rafId = requestAnimationFrame(tick);
    } else {
        rafId = null;
    }
}

function startLoop() {
    if (prefersReducedMotion || document.hidden || rafId !== null) return;
    if (state.tierIndex === 2 && !hasActiveTransition()) return;
    lastTime = performance.now();
    lastRenderAt = 0;
    rafId = requestAnimationFrame(tick);
}

function wakeLoop() {
    if (prefersReducedMotion) {
        drawFrame(state.time || 1.4);
        return;
    }
    if (!document.hidden && rafId === null) {
        lastTime = performance.now();
        lastRenderAt = 0;
        rafId = requestAnimationFrame(tick);
    }
}

function stopLoop() {
    if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
    }
}

// Lightweight read-only perf diagnostics
Object.defineProperty(window, "__guiFrantzPerf", {
    configurable: true,
    get() {
        return {
            tier: currentTier().name,
            dpr: state.dpr,
            emaRenderMs: Number(state.emaRenderMs.toFixed(2)),
            activeLoop: rafId !== null,
        };
    },
});

// ============================================================
// 2. Magnetic Buttons, Foil Sheen, Spotlight, Keyboard & Touch
// ============================================================

const magneticItems = [...document.querySelectorAll("[data-magnetic]")].map((el) => ({
    el,
    inner: el.querySelector(".btn-inner"),
    tx: 0,
    ty: 0,
    x: 0,
    y: 0,
}));

const pathPhysics = [...document.querySelectorAll(".path-item[data-tone]")].map((item) => ({
    item,
    link: item.querySelector("a.path-link"),
    logo: item.querySelector("[data-tilt]"),
    tx: 0,
    ty: 0,
    x: 0,
    y: 0,
    trx: 0,
    try: 0,
    rx: 0,
    ry: 0,
})).filter((p) => Boolean(p.link));

function resetInteractiveTransforms() {
    for (let i = 0; i < magneticItems.length; i += 1) {
        const m = magneticItems[i];
        m.tx = 0;
        m.ty = 0;
        m.x = 0;
        m.y = 0;
        m.el.style.transform = "";
        if (m.inner) m.inner.style.transform = "";
    }
    for (let i = 0; i < pathPhysics.length; i += 1) {
        const p = pathPhysics[i];
        p.tx = 0;
        p.ty = 0;
        p.x = 0;
        p.y = 0;
        p.trx = 0;
        p.try = 0;
        p.rx = 0;
        p.ry = 0;
        p.link.style.transform = "";
        if (p.logo) p.logo.style.transform = "";
    }
    state.pointerActive = false;
    setSignal("IDLE", "default", false);
}

function updateMagnetics(dt) {
    if (!isFinePointer) return;
    const lerp = 1 - Math.exp(-dt * 12);
    for (let i = 0; i < magneticItems.length; i += 1) {
        const m = magneticItems[i];
        m.x += (m.tx - m.x) * lerp;
        m.y += (m.ty - m.y) * lerp;

        if (Math.abs(m.x) < 0.02 && Math.abs(m.y) < 0.02 && m.tx === 0 && m.ty === 0) {
            m.x = 0;
            m.y = 0;
            m.el.style.transform = "";
            if (m.inner) m.inner.style.transform = "";
        } else {
            m.el.style.transform = `translate3d(${m.x.toFixed(2)}px, ${m.y.toFixed(2)}px, 0)`;
            if (m.inner) {
                m.inner.style.transform = `translate3d(${(m.x * 0.42).toFixed(2)}px, ${(m.y * 0.42).toFixed(2)}px, 0)`;
            }
        }
    }

    for (let i = 0; i < pathPhysics.length; i += 1) {
        const p = pathPhysics[i];
        p.x += (p.tx - p.x) * lerp;
        p.y += (p.ty - p.y) * lerp;
        p.rx += (p.trx - p.rx) * lerp;
        p.ry += (p.try - p.ry) * lerp;

        const settled =
            Math.abs(p.x) < 0.02 && Math.abs(p.y) < 0.02 &&
            Math.abs(p.rx) < 0.03 && Math.abs(p.ry) < 0.03 &&
            p.tx === 0 && p.ty === 0 && p.trx === 0 && p.try === 0;

        if (settled) {
            p.x = 0;
            p.y = 0;
            p.rx = 0;
            p.ry = 0;
            p.link.style.transform = "";
            if (p.logo) p.logo.style.transform = "";
        } else {
            p.link.style.transform = `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, 0)`;
            if (p.logo) {
                p.logo.style.transform = `perspective(260px) translate3d(${(p.x * 0.45).toFixed(2)}px, ${(p.y * 0.45).toFixed(2)}px, 0) rotateX(${p.rx.toFixed(2)}deg) rotateY(${p.ry.toFixed(2)}deg)`;
            }
        }
    }
}

function formatCoord(n) {
    return String(Math.max(0, Math.round(n))).padStart(4, "0");
}

function isTouchEvent(e) {
    return e.pointerType === "touch";
}

function bindInteractions() {
    window.addEventListener("pointermove", (e) => {
        if (isTouchEvent(e) || !isFinePointer) return;
        state.pointerX = e.clientX;
        state.pointerY = e.clientY;
        state.pointerActive = true;

        const pctX = (e.clientX / Math.max(state.width, 1)) * 100;
        const pctY = (e.clientY / Math.max(state.height, 1)) * 100;
        rootStyle.setProperty("--mx", `${pctX.toFixed(1)}%`);
        rootStyle.setProperty("--my", `${pctY.toFixed(1)}%`);

        if (coordsEl) {
            coordsEl.textContent = `${formatCoord(e.clientX)} / ${formatCoord(e.clientY)}`;
        }
    }, { passive: true });

    document.addEventListener("pointerleave", (e) => {
        if (isTouchEvent(e)) return;
        state.pointerActive = false;
    });

    // Magnetic button specular + pull (fine pointer only) & keyboard focus parity
    for (const m of magneticItems) {
        const tone = m.el.dataset.tone || "default";
        const signal = m.el.dataset.signal || "READY";

        m.el.addEventListener("pointermove", (e) => {
            if (isTouchEvent(e) || !isFinePointer) return;
            const rect = m.el.getBoundingClientRect();
            const relX = e.clientX - rect.left;
            const relY = e.clientY - rect.top;

            m.el.style.setProperty("--bx", `${relX.toFixed(1)}px`);
            m.el.style.setProperty("--by", `${relY.toFixed(1)}px`);

            if (!prefersReducedMotion && state.tierIndex < 2) {
                const dx = (relX - rect.width * 0.5) / (rect.width * 0.5);
                const dy = (relY - rect.height * 0.5) / (rect.height * 0.5);
                m.tx = Math.max(-7, Math.min(7, dx * 7));
                m.ty = Math.max(-6, Math.min(6, dy * 6));
            }
        });

        m.el.addEventListener("pointerenter", (e) => {
            if (isTouchEvent(e) || !isFinePointer) return;
            setSignal(signal, tone, true);
        });

        m.el.addEventListener("pointerleave", (e) => {
            if (isTouchEvent(e)) return;
            m.tx = 0;
            m.ty = 0;
            setSignal("IDLE", "default", false);
        });

        m.el.addEventListener("focus", () => {
            setSignal(signal, tone, true);
        });

        m.el.addEventListener("blur", () => {
            m.tx = 0;
            m.ty = 0;
            setSignal("IDLE", "default", false);
        });
    }

    // Path ledger rows: spring-damped magnetic pull, logo parallax/tilt, specular sheen & focus parity
    for (const p of pathPhysics) {
        const tone = p.item.dataset.tone || "default";
        const signal = p.item.dataset.signal || "PATH";

        p.link.addEventListener("pointermove", (e) => {
            if (isTouchEvent(e) || !isFinePointer) return;
            const rect = p.link.getBoundingClientRect();
            const lx = e.clientX - rect.left;
            const ly = e.clientY - rect.top;
            p.link.style.setProperty("--cx", `${lx.toFixed(1)}px`);
            p.link.style.setProperty("--cy", `${ly.toFixed(1)}px`);

            if (!prefersReducedMotion && state.tierIndex < 2) {
                const nx = (lx / rect.width) * 2 - 1;
                const ny = (ly / rect.height) * 2 - 1;
                p.tx = Math.max(-4, Math.min(4, nx * 4));
                p.ty = Math.max(-2.5, Math.min(2.5, ny * 2.5));
                p.trx = -ny * 6;
                p.try = nx * 6;
                wakeLoop();
            }
        });

        p.link.addEventListener("pointerenter", (e) => {
            if (isTouchEvent(e) || !isFinePointer) return;
            setSignal(signal, tone, true);
        });

        p.link.addEventListener("pointerleave", (e) => {
            if (isTouchEvent(e)) return;
            p.tx = 0;
            p.ty = 0;
            p.trx = 0;
            p.try = 0;
            setSignal("IDLE", "default", false);
        });

        p.link.addEventListener("focus", () => {
            setSignal(signal, tone, true);
        });

        p.link.addEventListener("blur", () => {
            p.tx = 0;
            p.ty = 0;
            p.trx = 0;
            p.try = 0;
            setSignal("IDLE", "default", false);
        });
    }
}

// ============================================================
// 3. Lifecycle & Init
// ============================================================

window.addEventListener("resize", resizeCanvas, { passive: true });

window.addEventListener("pageshow", () => {
    resetInteractiveTransforms();
    if (prefersReducedMotion || state.tierIndex === 2) {
        drawFrame(state.time || 1.4);
    } else {
        startLoop();
    }
});

document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        stopLoop();
    } else if (!prefersReducedMotion) {
        startLoop();
    }
});

reducedMotionQuery.addEventListener("change", (e) => {
    prefersReducedMotion = e.matches;
    if (prefersReducedMotion) {
        stopLoop();
        drawFrame(state.time || 1.4);
    } else {
        startLoop();
    }
});

finePointerQuery.addEventListener("change", (e) => {
    isFinePointer = e.matches;
    if (!isFinePointer) {
        resetInteractiveTransforms();
    }
});

applyCanvasSize(window.innerWidth, window.innerHeight);
bindInteractions();

if (prefersReducedMotion || state.tierIndex === 2) {
    drawFrame(1.4);
} else {
    startLoop();
}
