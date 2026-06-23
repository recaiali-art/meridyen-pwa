import React, { useState, useMemo } from "react";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ReferenceLine, ResponsiveContainer, Cell,
} from "recharts";

/* ============================ design tokens ============================ */
const C = {
  ink: "#0E1822",
  ink2: "#14222E",
  inkLine: "#22323F",
  paper: "#F4EFE4",
  card: "#FBF8F1",
  hair: "rgba(20,34,46,0.12)",
  text: "#16242E",
  textMute: "#5C6B73",
  cream: "#E9E3D5",
  creamMute: "#9AA7AE",
  up: "#2E7D6B",     // viridian — yukarı
  base: "#C19A41",   // pirinç — baz / hisse B
  steel: "#3E6B8C",  // çelik mavi — hisse A
  down: "#B5502F",   // kiremit — aşağı
};
const serif = "'Fraunces', Georgia, serif";
const sans = "'Inter', system-ui, sans-serif";
const mono = "'IBM Plex Mono', ui-monospace, monospace";

/* ============================ helpers ============================ */
const fmt = (n, d = 0) =>
  n == null || isNaN(n) ? "—" : Number(n).toLocaleString("tr-TR", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (n, d = 0) => (n == null || isNaN(n) ? "—" : `${n >= 0 ? "+" : ""}${fmt(n, d)}%`);
// ortak getiri ekseni (mevcut fiyata göre %), iki hisseyi üst üste bindirmek için
const RMIN = -70, RMAX = 140, RBINS = 60, RW = (RMAX - RMIN) / RBINS;
const parseNum = (s) => {
  if (s == null) return NaN;
  const m = String(s).replace(",", ".").match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : NaN;
};

// tohumlu (seeded) rastgele sayı üretici — kaydırıcı sürüklenirken histogramın
// gürültüyle değil yalnızca olasılık değişimiyle akıcı şekilde değişmesini sağlar
function mulberry32(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function randnFrom(rng) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
// üç (veya N) olasılığı, biri sürüklenirken toplamı her zaman %100'de tutarak
// diğerlerini kendi aralarındaki orana sadık kalarak yeniden ölçekler
function adjustProbs(probs, idx, newVal) {
  const v = Math.max(0.02, Math.min(0.96, newVal));
  const remaining = 1 - v;
  const otherIdx = probs.map((_, i) => i).filter((i) => i !== idx);
  const otherSum = otherIdx.reduce((a, i) => a + probs[i], 0) || 1;
  const next = [...probs];
  next[idx] = v;
  otherIdx.forEach((i) => { next[i] = (probs[i] / otherSum) * remaining; });
  return next;
}

function runMonteCarlo(scenarios, price, N = 30000, seed = 42) {
  const rng = mulberry32(seed);
  const sc = (scenarios || []).map((s) => ({ prob: Number(s.prob) || 0, fv: Number(s.fairValue) || 0, name: s.name }));
  const tot = sc.reduce((a, b) => a + b.prob, 0) || 1;
  sc.forEach((s) => (s.prob /= tot));
  const cum = []; let c = 0;
  sc.forEach((s) => { c += s.prob; cum.push(c); });
  const draws = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const r = rng(); let k = 0;
    while (k < cum.length - 1 && r > cum[k]) k++;
    const s = sc[k]; const spread = Math.max(s.fv * 0.13, 1);
    let d = s.fv + randnFrom(rng) * spread; if (d < 0) d = 0;
    draws[i] = d;
  }
  const sorted = Float64Array.from(draws).sort();
  const P = (p) => sorted[Math.min(N - 1, Math.floor((p / 100) * N))];
  const mean = draws.reduce((a, b) => a + b, 0) / N;
  const below = (x) => { let n = 0; for (let i = 0; i < N; i++) if (draws[i] < x) n++; return n / N; };
  const stats = { p5: P(5), p25: P(25), p50: P(50), p75: P(75), p95: P(95), mean };
  const lo = 0, hi = Math.max(price, stats.p95) * 1.25, bins = 48, w = (hi - lo) / bins;
  const hist = Array.from({ length: bins }, (_, i) => ({ x: lo + w * (i + 0.5), d: 0 }));
  for (let i = 0; i < N; i++) { let b = Math.floor((draws[i] - lo) / w); if (b < 0) b = 0; if (b >= bins) b = bins - 1; hist[b].d++; }
  hist.forEach((h) => (h.d = h.d / N));
  const ev = sc.reduce((a, s) => a + s.prob * s.fv, 0);
  // getiri-uzayı (mevcut fiyata göre %) — karşılaştırma için ortak ızgara
  const histR = Array.from({ length: RBINS }, (_, i) => ({ r: RMIN + RW * (i + 0.5), d: 0 }));
  for (let i = 0; i < N; i++) {
    const rr = (draws[i] / price - 1) * 100;
    let b = Math.floor((rr - RMIN) / RW); if (b < 0) b = 0; if (b >= RBINS) b = RBINS - 1;
    histR[b].d++;
  }
  histR.forEach((h) => (h.d /= N));
  const statsR = { p5: (stats.p5 / price - 1) * 100, p50: (stats.p50 / price - 1) * 100, p95: (stats.p95 / price - 1) * 100, mean: (mean / price - 1) * 100 };
  return { stats, ev, hist, histR, statsR, price, pLoss: below(price), pDeep: below(price * 0.78) };
}

// kesik/bozuk JSON için son çare onarım: açık kalan tırnak/parantezleri kapatır
function repairJSON(raw) {
  let s = raw;
  let inStr = false, q = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '"' && s[i - 1] !== "\\") q++;
  }
  if (q % 2 === 1) s += '"'; // yarım kalan string'i kapat
  s = s.replace(/,\s*$/, "").replace(/:\s*$/, ":null");
  const stack = []; inStr = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"' && s[i - 1] !== "\\") inStr = !inStr;
    if (inStr) continue;
    if (c === "{" || c === "[") stack.push(c);
    else if (c === "}" || c === "]") stack.pop();
  }
  while (stack.length) s += stack.pop() === "{" ? "}" : "]";
  return s;
}

const cleanJSON = (txt) => {
  const t = (txt || "").replace(/```json/gi, "").replace(/```/g, "").trim();
  const s = t.indexOf("{");
  if (s < 0) throw new Error("Model geçerli veri döndürmedi.");
  const body = t.slice(s);
  try { return JSON.parse(body); } catch (_) { /* devam */ }
  const e = body.lastIndexOf("}");
  if (e > 0) { try { return JSON.parse(body.slice(0, e + 1)); } catch (_) { /* devam */ } }
  try { return JSON.parse(repairJSON(body)); }
  catch (_) { throw new Error("Yanıt eksik geldi (muhtemelen kesildi)."); }
};

async function callClaude({ system, user, search }) {
  // Not: Claude.ai artifact ortamının aksine, burada anahtar tarayıcıya hiç
  // gelmiyor — istek önce kendi sunucumuzdaki /api/research'e gidiyor, o da
  // Anthropic'i sunucu tarafında (ortam değişkenindeki anahtarla) çağırıyor.
  const res = await fetch("/api/research", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ system, user, search }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Bağlantı hatası (" + res.status + ").");
  return data.text || "";
}

const SYS_A = `Sen MERİDYEN VARLIK'ta kıdemli bir hisse analistisin. KISA VE ÖZ ol — yanıtın 1000 token sınırı içinde TAMAMEN bitmek ZORUNDA, aksi halde geçersiz sayılır.
En fazla 2 web_search yap (fiyat + analist hedefleri için), sonra DOĞRUDAN JSON üret. Ara açıklama, özet metni veya yorum YAZMA.
Telif: kaynakları kendi cümlelerinle özetle, alıntı yapma.
Anahtar sürücüye göre (petrol/faiz/kur/talep vb.) 3 senaryo kur: Ayı/Baz/Boğa; olasılık toplamı 1.0, her birine 12 aylık adil değer ata.
SADECE geçerli JSON döndür, markdown/açıklama YOK. Her metin alanını belirtilen sınırın AÇIKÇA ALTINDA tut:
{"company":{"name":"","ticker":"","exchange":"","currency":"","asOf":"kısa tarih"},
"snapshot":{"price":0,"changePct":0,"marketCap":"örn '450 mlr TL'","peRatio":"","evEbitda":"","week52Low":0,"week52High":0,"dividendYield":"","nextEarnings":"kısa tarih","analystRating":"max 2 kelime"},
"analystTargets":{"low":0,"avg":0,"high":0,"count":0},
"keyDriver":"max 5 kelime",
"scenarios":[{"name":"Ayı","driver":"max 6 kelime","prob":0,"fairValue":0,"note":"max 10 kelime"},{"name":"Baz","driver":"max 6 kelime","prob":0,"fairValue":0,"note":"max 10 kelime"},{"name":"Boğa","driver":"max 6 kelime","prob":0,"fairValue":0,"note":"max 10 kelime"}],
"technical":{"supports":[0,0],"resistances":[0,0]}}`;

const SYS_B = `Sen MERİDYEN VARLIK analistisin. Sana JSON formatında hisse verisi verildi. KISA VE ÖZ yaz — yanıtın 1000 token sınırı içinde TAMAMEN bitmek ZORUNDA, aksi halde geçersiz sayılır.
Türkçe, profesyonel, sade bir özel müşteri raporu üret. technical.supports/resistances kullanarak kademeli giriş (DCA) ve stop öner. Bu yatırım tavsiyesi değildir, eğitim/araştırma çerçevesidir.
SADECE geçerli JSON döndür, markdown yok. Her alanı belirtilen sınırın AÇIKÇA ALTINDA tut:
{"summary":"max 3 kısa cümle",
"fundamental":"max 2 kısa cümle",
"macro":"max 2 kısa cümle",
"valuation":"max 2 kısa cümle",
"entryPlan":[{"tranche":"1","level":"~X","pct":"%20-25","rationale":"max 6 kelime"},{"tranche":"2","level":"~X","pct":"%25","rationale":"max 6 kelime"},{"tranche":"3","level":"~X","pct":"%25-30","rationale":"max 6 kelime"}],
"stops":{"hardStop":"kısa","invalidation":["max 8 kelime","max 8 kelime"]},
"risks":["max 8 kelime","max 8 kelime","max 8 kelime"]}`;

/* ============================ tiny UI atoms ============================ */
const Eyebrow = ({ children, color = C.base }) => (
  <div style={{ font: `600 11px/1 ${mono}`, letterSpacing: "0.22em", textTransform: "uppercase", color }}>{children}</div>
);
const SectionHead = ({ n, title }) => (
  <div style={{ display: "flex", alignItems: "baseline", gap: 14, borderBottom: `1px solid ${C.hair}`, paddingBottom: 10, marginBottom: 18 }}>
    <span style={{ font: `600 13px ${mono}`, color: C.base, letterSpacing: "0.1em" }}>{n}</span>
    <h3 style={{ font: `560 22px ${serif}`, color: C.text, margin: 0, fontVariationSettings: "'opsz' 30" }}>{title}</h3>
  </div>
);
const Prose = ({ children }) => (
  <p style={{ font: `400 15.5px/1.7 ${sans}`, color: C.text, whiteSpace: "pre-line", margin: 0 }}>{children}</p>
);

/* ============================ charts ============================ */
function ScenarioChart({ scenarios, price, currency }) {
  const colors = { Ayı: C.down, Baz: C.base, Boğa: C.up };
  const data = scenarios.map((s) => ({ name: s.name, fv: Number(s.fairValue), prob: Math.round(Number(s.prob) * 100) }));
  return (
    <div style={{ height: 230 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 18, right: 12, left: 4, bottom: 0 }}>
          <CartesianGrid stroke={C.hair} vertical={false} />
          <XAxis dataKey="name" tick={{ fill: C.textMute, fontFamily: mono, fontSize: 12 }} axisLine={{ stroke: C.hair }} tickLine={false} />
          <YAxis tick={{ fill: C.textMute, fontFamily: mono, fontSize: 11 }} axisLine={false} tickLine={false} width={46} />
          <Tooltip
            contentStyle={{ background: C.ink, border: "none", borderRadius: 8, fontFamily: mono, fontSize: 12, color: C.cream }}
            formatter={(v, k, p) => [`${fmt(v)} ${currency}  ·  %${p.payload.prob}`, "Adil değer · olasılık"]}
          />
          <ReferenceLine y={price} stroke={C.ink} strokeDasharray="5 4" label={{ value: `şimdi ${fmt(price)}`, position: "right", fill: C.ink, fontFamily: mono, fontSize: 10 }} />
          <Bar dataKey="fv" radius={[5, 5, 0, 0]} barSize={64}>
            {data.map((d, i) => <Cell key={i} fill={colors[d.name] || C.base} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function MonteCarloChart({ mc, price, currency }) {
  const { hist, stats } = mc;
  return (
    <div style={{ height: 300 }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={hist} margin={{ top: 16, right: 16, left: 4, bottom: 4 }}>
          <defs>
            <linearGradient id="ridge" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.base} stopOpacity={0.55} />
              <stop offset="100%" stopColor={C.base} stopOpacity={0.05} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={C.hair} vertical={false} />
          <XAxis dataKey="x" type="number" domain={["dataMin", "dataMax"]}
            tick={{ fill: C.textMute, fontFamily: mono, fontSize: 11 }} axisLine={{ stroke: C.hair }} tickLine={false}
            tickFormatter={(v) => fmt(v)} />
          <YAxis hide />
          <Tooltip
            contentStyle={{ background: C.ink, border: "none", borderRadius: 8, fontFamily: mono, fontSize: 12, color: C.cream }}
            labelFormatter={(v) => `${fmt(v)} ${currency}`}
            formatter={(v) => [`%${(v * 100).toFixed(2)} yoğunluk`, ""]} />
          <Area type="monotone" dataKey="d" stroke={C.base} strokeWidth={1.5} fill="url(#ridge)" />
          <ReferenceLine x={stats.p5} stroke={C.down} strokeDasharray="4 4" label={{ value: "P5", position: "top", fill: C.down, fontFamily: mono, fontSize: 10 }} />
          <ReferenceLine x={stats.p50} stroke={C.ink} label={{ value: "medyan", position: "top", fill: C.ink, fontFamily: mono, fontSize: 10 }} />
          <ReferenceLine x={stats.p95} stroke={C.up} strokeDasharray="4 4" label={{ value: "P95", position: "top", fill: C.up, fontFamily: mono, fontSize: 10 }} />
          <ReferenceLine x={price} stroke={C.text} strokeWidth={2} label={{ value: `şimdi`, position: "insideTopRight", fill: C.text, fontFamily: mono, fontSize: 10 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function TargetRange({ t, price, currency }) {
  const lo = Number(t.low), hi = Number(t.high), avg = Number(t.avg);
  const span = hi - lo || 1;
  const pos = (v) => Math.max(0, Math.min(100, ((v - lo) / span) * 100));
  return (
    <div style={{ padding: "8px 4px 2px" }}>
      <div style={{ position: "relative", height: 8, background: C.cream, borderRadius: 6 }}>
        <div style={{ position: "absolute", left: `${pos(price)}%`, top: -6, bottom: -6, width: 2, background: C.text }} />
        <div style={{ position: "absolute", left: `${pos(avg)}%`, top: -10, bottom: -10, width: 2, background: C.base }} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10, font: `500 12px ${mono}`, color: C.textMute }}>
        <span>düşük {fmt(lo)}</span>
        <span style={{ color: C.base }}>ort. {fmt(avg)}</span>
        <span>yüksek {fmt(hi)}</span>
      </div>
      <div style={{ marginTop: 6, font: `500 12px ${mono}`, color: C.text }}>şimdi {fmt(price)} {currency} · {t.count} kurum</div>
    </div>
  );
}

/* ============================ stat card ============================ */
const Stat = ({ k, v, accent }) => (
  <div style={{ background: C.card, border: `1px solid ${C.hair}`, borderRadius: 10, padding: "12px 14px" }}>
    <div style={{ font: `600 10px ${mono}`, letterSpacing: "0.12em", textTransform: "uppercase", color: C.textMute }}>{k}</div>
    <div style={{ font: `500 18px ${mono}`, color: accent || C.text, marginTop: 5 }}>{v}</div>
  </div>
);

/* ============================ report ============================ */
function Report({ a, b, mc, onReset }) {
  const cur = a.company.currency || "";
  const sn = a.snapshot;
  const [weights, setWeights] = useState(() => a.scenarios.map((s) => Math.round((Number(s.prob) || 0) * 100)));
  const wTotal = weights.reduce((x, y) => x + y, 0) || 1;
  const liveScenarios = a.scenarios.map((s, i) => ({ ...s, prob: weights[i] / 100 }));
  const liveMc = useMemo(() => runMonteCarlo(liveScenarios, Number(sn.price), 12000), [weights, sn.price]);
  const scColor = (n) => (n === "Ayı" ? C.down : n === "Boğa" ? C.up : C.base);
  const up = (liveMc.stats.p50 - sn.price) / sn.price * 100;
  const evUp = (liveMc.ev - sn.price) / sn.price * 100;
  const handleExport = () => {
    const prev = document.title;
    document.title = `${a.company.ticker || a.company.name} — Meridyen Araştırma`;
    window.print();
    setTimeout(() => { document.title = prev; }, 800);
  };
  return (
    <div style={{ background: C.paper, minHeight: "100%", color: C.text }}>
      {/* report header band */}
      <div className="report-header-band" style={{ background: C.ink, color: C.cream, padding: "26px clamp(18px,5vw,56px)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 10 }}>
          <Eyebrow color={C.base}>Meridyen Varlık · Özel Müşteri Araştırması</Eyebrow>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <span style={{ font: `500 11px ${mono}`, color: C.creamMute }}>{a.company.asOf}</span>
            <button className="no-print" onClick={handleExport} style={{ background: "transparent", border: `1px solid ${C.base}`, color: C.base, borderRadius: 8, padding: "7px 14px", font: `600 12px ${sans}`, cursor: "pointer", whiteSpace: "nowrap" }}>↓ PDF indir</button>
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 16, marginTop: 14 }}>
          <div>
            <h1 style={{ font: `560 clamp(30px,6vw,46px)/1 ${serif}`, margin: 0, color: "#fff", fontVariationSettings: "'opsz' 40" }}>{a.company.name}</h1>
            <div style={{ font: `500 13px ${mono}`, color: C.creamMute, marginTop: 8 }}>{a.company.ticker} · {a.company.exchange}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ font: `500 34px ${mono}`, color: "#fff" }}>{fmt(sn.price, 2)} <span style={{ fontSize: 16, color: C.creamMute }}>{cur}</span></div>
            <div style={{ font: `500 14px ${mono}`, color: sn.changePct >= 0 ? C.up : C.down, marginTop: 2 }}>{pct(sn.changePct, 2)}</div>
          </div>
        </div>
      </div>

      <div className="report-body" style={{ maxWidth: 880, margin: "0 auto", padding: "clamp(22px,4vw,40px) clamp(18px,5vw,40px) 60px" }}>
        {/* exec summary */}
        <div style={{ borderLeft: `3px solid ${C.base}`, paddingLeft: 18, marginBottom: 34 }}>
          <Eyebrow>00 · Yönetici Özeti</Eyebrow>
          <p style={{ font: `420 19px/1.6 ${serif}`, color: C.text, margin: "12px 0 0", fontVariationSettings: "'opsz' 24" }}>{b.summary}</p>
        </div>

        {/* snapshot grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 10, marginBottom: 40 }}>
          <Stat k="Piyasa Değeri" v={sn.marketCap} />
          <Stat k="F/K" v={sn.peRatio} />
          <Stat k="FD/FAVÖK" v={sn.evEbitda} />
          <Stat k="52H Aralık" v={`${fmt(sn.week52Low)}–${fmt(sn.week52High)}`} />
          <Stat k="Temettü Verimi" v={sn.dividendYield} />
          <Stat k="Sonraki Bilanço" v={sn.nextEarnings} />
          <Stat k="Analist Notu" v={sn.analystRating} accent={C.up} />
          <Stat k="Anahtar Sürücü" v={a.keyDriver} accent={C.base} />
        </div>

        <div style={{ marginBottom: 38 }}><SectionHead n="01" title="Temel Analiz" /><Prose>{b.fundamental}</Prose></div>
        <div style={{ marginBottom: 38 }}><SectionHead n="02" title="Makro & Sektör Sürücüleri" /><Prose>{b.macro}</Prose></div>

        <div style={{ marginBottom: 38 }}>
          <SectionHead n="03" title="Değerleme & Analist Hedefleri" />
          <Prose>{b.valuation}</Prose>
          <div style={{ marginTop: 18 }}><TargetRange t={a.analystTargets} price={sn.price} currency={cur} /></div>
        </div>

        {/* scenarios */}
        <div style={{ marginBottom: 38 }}>
          <SectionHead n="04" title="Senaryo Analizi" />
          <ScenarioChart scenarios={liveScenarios} price={sn.price} currency={cur} />
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 16, font: `400 13.5px ${sans}` }}>
            <thead>
              <tr style={{ textAlign: "left", color: C.textMute, font: `600 11px ${mono}`, letterSpacing: "0.08em" }}>
                <th style={{ padding: "8px 6px" }}>SENARYO</th><th>SÜRÜCÜ</th><th style={{ textAlign: "right" }}>OLASILIK</th><th style={{ textAlign: "right" }}>ADİL DEĞER</th>
              </tr>
            </thead>
            <tbody>
              {liveScenarios.map((s, i) => (
                <tr key={i} style={{ borderTop: `1px solid ${C.hair}` }}>
                  <td style={{ padding: "10px 6px", font: `600 13.5px ${sans}`, color: s.name === "Ayı" ? C.down : s.name === "Boğa" ? C.up : C.base }}>{s.name}</td>
                  <td style={{ color: C.textMute }}>{s.driver}</td>
                  <td style={{ textAlign: "right", fontFamily: mono }}>%{Math.round((weights[i] / wTotal) * 100)}</td>
                  <td style={{ textAlign: "right", fontFamily: mono, color: C.text }}>{fmt(s.fairValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* expected value + interactive weighting */}
        <div style={{ marginBottom: 38 }}>
          <SectionHead n="05" title="Olasılık-Ağırlıklı Beklenen Değer" />
          <div style={{ background: C.card, border: `1px solid ${C.hair}`, borderRadius: 12, padding: "16px 18px", marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <Eyebrow>Senaryo olasılıklarını ayarla</Eyebrow>
              <button className="no-print" onClick={() => setWeights(a.scenarios.map((s) => Math.round((Number(s.prob) || 0) * 100)))}
                style={{ background: "transparent", border: `1px solid ${C.hair}`, color: C.textMute, borderRadius: 8, padding: "5px 12px", font: `600 11px ${sans}`, cursor: "pointer" }}>
                Analist varsayımına dön
              </button>
            </div>
            {a.scenarios.map((s, i) => {
              const col = scColor(s.name); const np = Math.round((weights[i] / wTotal) * 100);
              return (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "7px 0" }}>
                  <span style={{ width: 52, font: `600 13px ${sans}`, color: col, flexShrink: 0 }}>{s.name}</span>
                  <input type="range" min={2} max={96} step={1} value={Math.round((weights[i] / wTotal) * 100)}
                    onChange={(e) => {
                      const curFracs = weights.map((w) => w / wTotal);
                      const nextFracs = adjustProbs(curFracs, i, Number(e.target.value) / 100);
                      setWeights(nextFracs.map((f) => Math.round(f * 100)));
                    }}
                    style={{ flex: 1, accentColor: col, cursor: "pointer" }} />
                  <span style={{ width: 46, textAlign: "right", font: `600 14px ${mono}`, color: C.text, flexShrink: 0 }}>%{np}</span>
                </div>
              );
            })}
            <div style={{ font: `400 11px/1.5 ${sans}`, color: C.textMute, marginTop: 8 }}>
              Bir kaydırıcıyı hareket ettirdiğinizde diğer ikisi kendi aralarındaki oranı koruyarak otomatik ayarlanır — toplam her zaman %100. Aşağıdaki grafik, beklenen değer ve Monte Carlo dağılımı bu ağırlıklara göre anında yeniden hesaplanır.
            </div>
          </div>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "stretch" }}>
            <div style={{ flex: "1 1 200px", background: C.ink, color: C.cream, borderRadius: 12, padding: "20px 22px" }}>
              <Eyebrow color={C.base}>Beklenen Adil Değer</Eyebrow>
              <div style={{ font: `500 38px ${mono}`, color: "#fff", marginTop: 8 }}>{fmt(liveMc.ev)}<span style={{ fontSize: 15, color: C.creamMute }}> {cur}</span></div>
              <div style={{ font: `500 14px ${mono}`, color: evUp >= 0 ? C.up : C.down, marginTop: 4 }}>{pct(evUp)} · bugüne göre</div>
            </div>
            <div style={{ flex: "2 1 320px", background: C.card, border: `1px solid ${C.hair}`, borderRadius: 12, padding: "16px 20px", font: `400 14px/1.6 ${sans}`, color: C.text }}>
              Üç senaryonun olasılıklarıyla ağırlıklandırılmış tek beklenen değer budur. Ancak bu rakamı bir "hedef" gibi okumak yanıltıcı olur — asıl bilgi aşağıdaki dağılımın <b>genişliğinde</b> saklı. Beklenen değer pozitif olsa bile, sol kuyruktaki sert düşüş ihtimali pozisyon büyüklüğünü belirleyen asıl faktördür.
            </div>
          </div>
        </div>

        {/* monte carlo — signature, live */}
        <div style={{ marginBottom: 38 }}>
          <SectionHead n="06" title="Monte Carlo · Olasılık Dağılımı" />
          <p style={{ font: `420 15px/1.6 ${sans}`, color: C.textMute, margin: "0 0 6px" }}>12.000 simülasyon · yukarıdaki ağırlıklara göre canlı güncellenir. Tek bir hedef değil, mümkün sonuçların dağılımı.</p>
          <MonteCarloChart mc={liveMc} price={sn.price} currency={cur} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(96px,1fr))", gap: 8, marginTop: 14 }}>
            {[["P5", liveMc.stats.p5, C.down], ["P25", liveMc.stats.p25], ["Medyan", liveMc.stats.p50, C.base], ["P75", liveMc.stats.p75], ["P95", liveMc.stats.p95, C.up]].map(([k, v, col], i) => (
              <div key={i} style={{ background: C.card, border: `1px solid ${C.hair}`, borderRadius: 8, padding: "9px 10px", textAlign: "center" }}>
                <div style={{ font: `600 10px ${mono}`, color: C.textMute, letterSpacing: "0.1em" }}>{k}</div>
                <div style={{ font: `500 16px ${mono}`, color: col || C.text, marginTop: 3 }}>{fmt(v)}</div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap", marginTop: 14, font: `500 13px ${mono}`, color: C.text }}>
            <span>Medyan getiri: <b style={{ color: up >= 0 ? C.up : C.down }}>{pct(up)}</b></span>
            <span>Bugün pahalı olma olasılığı: <b style={{ color: C.down }}>%{Math.round(liveMc.pLoss * 100)}</b></span>
            <span>Sert düşüş (-%22) olasılığı: <b style={{ color: C.down }}>%{Math.round(liveMc.pDeep * 100)}</b></span>
          </div>
        </div>

        {/* entry & stops */}
        <div style={{ marginBottom: 38 }}>
          <SectionHead n="07" title="Teknik Seviyeler & Giriş Çerçevesi" />
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
            <div style={{ flex: "1 1 200px", background: C.card, border: `1px solid ${C.hair}`, borderRadius: 10, padding: "12px 14px" }}>
              <div style={{ font: `600 10px ${mono}`, color: C.up, letterSpacing: "0.12em" }}>DİRENÇLER</div>
              <div style={{ font: `500 15px ${mono}`, color: C.text, marginTop: 6 }}>{(a.technical.resistances || []).map((x) => fmt(x)).join("  ·  ")}</div>
            </div>
            <div style={{ flex: "1 1 200px", background: C.card, border: `1px solid ${C.hair}`, borderRadius: 10, padding: "12px 14px" }}>
              <div style={{ font: `600 10px ${mono}`, color: C.down, letterSpacing: "0.12em" }}>DESTEKLER</div>
              <div style={{ font: `500 15px ${mono}`, color: C.text, marginTop: 6 }}>{(a.technical.supports || []).map((x) => fmt(x)).join("  ·  ")}</div>
            </div>
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", font: `400 13.5px ${sans}` }}>
            <thead>
              <tr style={{ textAlign: "left", color: C.textMute, font: `600 11px ${mono}`, letterSpacing: "0.08em" }}>
                <th style={{ padding: "8px 6px" }}>KADEME</th><th>SEVİYE</th><th>PAY</th><th>MANTIK</th>
              </tr>
            </thead>
            <tbody>
              {(b.entryPlan || []).map((e, i) => (
                <tr key={i} style={{ borderTop: `1px solid ${C.hair}` }}>
                  <td style={{ padding: "10px 6px", font: `600 13px ${mono}`, color: C.text, whiteSpace: "nowrap" }}>{e.tranche}</td>
                  <td style={{ fontFamily: mono, color: C.text, whiteSpace: "nowrap" }}>{e.level}</td>
                  <td style={{ fontFamily: mono, color: C.base, whiteSpace: "nowrap" }}>{e.pct}</td>
                  <td style={{ color: C.textMute }}>{e.rationale}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ background: "rgba(181,80,47,0.07)", border: `1px solid rgba(181,80,47,0.25)`, borderRadius: 10, padding: "14px 16px", marginTop: 16 }}>
            <div style={{ font: `600 11px ${mono}`, color: C.down, letterSpacing: "0.1em", marginBottom: 8 }}>STOP & TEZ-GEÇERSİZLEŞTİRİCİLER</div>
            <div style={{ font: `500 14px ${mono}`, color: C.text, marginBottom: 8 }}>Hard-stop: {b.stops?.hardStop}</div>
            <ul style={{ margin: 0, paddingLeft: 18, font: `400 14px/1.6 ${sans}`, color: C.text }}>
              {(b.stops?.invalidation || []).map((x, i) => <li key={i}>{x}</li>)}
            </ul>
          </div>
        </div>

        {/* risks */}
        <div style={{ marginBottom: 30 }}>
          <SectionHead n="08" title="Riskler & Çekinceler" />
          <ul style={{ margin: 0, paddingLeft: 18, font: `400 15px/1.7 ${sans}`, color: C.text }}>
            {(b.risks || []).map((r, i) => <li key={i} style={{ marginBottom: 6 }}>{r}</li>)}
          </ul>
          {a.dataNotes && <p style={{ font: `400 13px/1.6 ${sans}`, color: C.textMute, marginTop: 14 }}>Veri notu: {a.dataNotes}</p>}
        </div>

        {/* disclaimer + reset */}
        <div style={{ borderTop: `1px solid ${C.hair}`, paddingTop: 18, font: `400 12px/1.6 ${sans}`, color: C.textMute }}>
          Bu rapor yapay zekâ tarafından canlı web araması ile üretilmiştir; rakamlar gecikmeli veya hatalı olabilir, işlem öncesi bağımsız teyit edilmelidir. İçerik genel araştırma/eğitim amaçlıdır, kişiye özel yatırım danışmanlığı veya alım-satım tavsiyesi <b>değildir</b>. Geçmiş performans gelecek getiriyi garanti etmez.
        </div>
        <div className="no-print" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 22 }}>
          <button onClick={handleExport} style={{ background: C.base, color: C.ink, border: "none", borderRadius: 10, padding: "13px 22px", font: `700 14px ${sans}`, cursor: "pointer" }}>
            ↓ Raporu PDF olarak indir
          </button>
          <button onClick={onReset} style={{ background: C.ink, color: C.cream, border: "none", borderRadius: 10, padding: "13px 22px", font: `600 14px ${sans}`, cursor: "pointer" }}>
            ← Yeni analiz başlat
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================ compare ============================ */
function Compare({ L, R, onReset }) {
  const cols = [C.steel, C.base];
  const names = [L.a.company, R.a.company];
  const sides = [L, R];
  const handleExport = () => {
    const prev = document.title;
    document.title = `${L.a.company.ticker} vs ${R.a.company.ticker} — Meridyen`;
    window.print();
    setTimeout(() => { document.title = prev; }, 800);
  };

  const evUp = (s) => (s.mc.ev / s.a.snapshot.price - 1) * 100;
  const tgtUp = (s) => (Number(s.a.analystTargets.avg) / s.a.snapshot.price - 1) * 100;

  const metrics = [
    { label: "Medyan getiri (MC)", get: (s) => s.mc.statsR.p50, f: (v) => pct(v), better: "high" },
    { label: "Beklenen getiri (ağırlıklı)", get: evUp, f: (v) => pct(v), better: "high" },
    { label: "Analist ort. potansiyel", get: tgtUp, f: (v) => pct(v), better: "high" },
    { label: "Bugün pahalı olma olasılığı", get: (s) => s.mc.pLoss * 100, f: (v) => `%${Math.round(v)}`, better: "low" },
    { label: "Sert düşüş olasılığı", get: (s) => s.mc.pDeep * 100, f: (v) => `%${Math.round(v)}`, better: "low" },
    { label: "F/K (düşük = ucuz)", get: (s) => parseNum(s.a.snapshot.peRatio), f: (v) => (isNaN(v) ? "—" : v.toFixed(1) + "x"), better: "low" },
    { label: "Temettü verimi", get: (s) => parseNum(s.a.snapshot.dividendYield), f: (v) => (isNaN(v) ? "—" : "%" + v.toFixed(1)), better: "high" },
  ];
  const leaderOf = (m) => {
    const a = m.get(L), b = m.get(R);
    if (isNaN(a) && isNaN(b)) return -1;
    if (isNaN(a)) return 1; if (isNaN(b)) return 0;
    if (a === b) return -1;
    return (m.better === "high" ? a > b : a < b) ? 0 : 1;
  };
  const tally = [0, 0];
  metrics.forEach((m) => { const l = leaderOf(m); if (l >= 0) tally[l]++; });

  // overlay distribution (ortak getiri ızgarası)
  const overlay = L.mc.histR.map((h, i) => ({ r: h.r, a: h.d, b: R.mc.histR[i].d }));

  return (
    <div style={{ background: C.paper, minHeight: "100%", color: C.text }}>
      <div className="report-header-band" style={{ background: C.ink, color: C.cream, padding: "26px clamp(18px,5vw,56px)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 10 }}>
          <Eyebrow color={C.base}>Meridyen Varlık · Karşılaştırmalı Dosya</Eyebrow>
          <button className="no-print" onClick={handleExport} style={{ background: "transparent", border: `1px solid ${C.base}`, color: C.base, borderRadius: 8, padding: "7px 14px", font: `600 12px ${sans}`, cursor: "pointer" }}>↓ PDF indir</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: 12, marginTop: 16 }}>
          {[0, 1].map((i) => (
            <div key={i} style={{ textAlign: i === 0 ? "left" : "right" }}>
              <div style={{ font: `500 11px ${mono}`, color: cols[i] }}>{names[i].ticker}</div>
              <div style={{ font: `560 clamp(20px,3.4vw,30px)/1.05 ${serif}`, color: "#fff", margin: "4px 0", fontVariationSettings: "'opsz' 30" }}>{names[i].name}</div>
              <div style={{ font: `500 18px ${mono}`, color: C.cream }}>{fmt(sides[i].a.snapshot.price, 2)} <span style={{ fontSize: 12, color: C.creamMute }}>{names[i].currency}</span></div>
            </div>
          ))}
          <div style={{ font: `500 13px ${mono}`, color: C.creamMute }}>vs</div>
        </div>
      </div>

      <div className="report-body" style={{ maxWidth: 920, margin: "0 auto", padding: "clamp(22px,4vw,40px) clamp(18px,5vw,40px) 60px" }}>
        {/* scorecard */}
        <div>
          <SectionHead n="01" title="Karşılaştırma Karnesi" />
          <p style={{ font: `420 14px/1.6 ${sans}`, color: C.textMute, margin: "0 0 16px" }}>
            Her metrikte hangi hissenin önde olduğu işaretli. Bu sayısal bir karşılaştırmadır, tavsiye değildir.
          </p>
          <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
            {[0, 1].map((i) => (
              <div key={i} style={{ flex: 1, background: C.card, border: `1px solid ${cols[i]}`, borderRadius: 10, padding: "12px 14px", textAlign: "center" }}>
                <div style={{ font: `600 11px ${mono}`, color: cols[i], letterSpacing: "0.06em" }}>{names[i].ticker}</div>
                <div style={{ font: `500 26px ${mono}`, color: C.text, marginTop: 4 }}>{tally[i]}<span style={{ fontSize: 13, color: C.textMute }}> / {metrics.length}</span></div>
                <div style={{ font: `400 11px ${sans}`, color: C.textMute }}>metrikte önde</div>
              </div>
            ))}
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", font: `400 13.5px ${sans}` }}>
            <thead>
              <tr style={{ color: C.textMute, font: `600 10.5px ${mono}`, letterSpacing: "0.06em" }}>
                <th style={{ textAlign: "left", padding: "8px 6px" }}>METRİK</th>
                <th style={{ textAlign: "right", color: cols[0] }}>{names[0].ticker}</th>
                <th style={{ textAlign: "right", color: cols[1] }}>{names[1].ticker}</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((m, i) => {
                const ld = leaderOf(m); const av = m.get(L), bv = m.get(R);
                const cell = (val, mine) => (
                  <td style={{ textAlign: "right", fontFamily: mono, padding: "10px 6px", color: ld === mine ? cols[mine] : C.textMute, fontWeight: ld === mine ? 700 : 400 }}>
                    {ld === mine ? "▸ " : ""}{m.f(val)}
                  </td>
                );
                return (
                  <tr key={i} style={{ borderTop: `1px solid ${C.hair}` }}>
                    <td style={{ padding: "10px 6px", color: C.text }}>{m.label}</td>
                    {cell(av, 0)}{cell(bv, 1)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* overlay distribution — signature */}
        <div style={{ marginTop: 38 }}>
          <SectionHead n="02" title="Getiri Dağılımı · Üst Üste" />
          <p style={{ font: `420 14px/1.6 ${sans}`, color: C.textMute, margin: "0 0 6px" }}>
            Her iki hissenin Monte Carlo dağılımı, mevcut fiyata göre % getiri ekseninde. Sağa kayan tepe daha yüksek beklenti, geniş sol kuyruk daha çok aşağı risk demek. 0 = bugünkü fiyat.
          </p>
          <div style={{ height: 300 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={overlay} margin={{ top: 16, right: 16, left: 4, bottom: 4 }}>
                <defs>
                  <linearGradient id="gA" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={cols[0]} stopOpacity={0.5} /><stop offset="100%" stopColor={cols[0]} stopOpacity={0.04} /></linearGradient>
                  <linearGradient id="gB" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={cols[1]} stopOpacity={0.5} /><stop offset="100%" stopColor={cols[1]} stopOpacity={0.04} /></linearGradient>
                </defs>
                <CartesianGrid stroke={C.hair} vertical={false} />
                <XAxis dataKey="r" type="number" domain={[RMIN, RMAX]} tick={{ fill: C.textMute, fontFamily: mono, fontSize: 11 }} axisLine={{ stroke: C.hair }} tickLine={false} tickFormatter={(v) => `${v > 0 ? "+" : ""}${v}%`} />
                <YAxis hide />
                <Tooltip contentStyle={{ background: C.ink, border: "none", borderRadius: 8, fontFamily: mono, fontSize: 12, color: C.cream }} labelFormatter={(v) => `${v > 0 ? "+" : ""}${Math.round(v)}% getiri`} formatter={(v, k) => [`%${(v * 100).toFixed(2)}`, k === "a" ? names[0].ticker : names[1].ticker]} />
                <Area type="monotone" dataKey="a" stroke={cols[0]} strokeWidth={1.5} fill="url(#gA)" />
                <Area type="monotone" dataKey="b" stroke={cols[1]} strokeWidth={1.5} fill="url(#gB)" />
                <ReferenceLine x={0} stroke={C.text} strokeWidth={2} label={{ value: "bugün", position: "insideTopRight", fill: C.text, fontFamily: mono, fontSize: 10 }} />
                <ReferenceLine x={L.mc.statsR.p50} stroke={cols[0]} strokeDasharray="4 3" />
                <ReferenceLine x={R.mc.statsR.p50} stroke={cols[1]} strokeDasharray="4 3" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div style={{ display: "flex", gap: 18, justifyContent: "center", marginTop: 6, font: `500 12px ${mono}` }}>
            <span style={{ color: cols[0] }}>● {names[0].ticker} · medyan {pct(L.mc.statsR.p50)}</span>
            <span style={{ color: cols[1] }}>● {names[1].ticker} · medyan {pct(R.mc.statsR.p50)}</span>
          </div>
        </div>

        {/* side-by-side detail cards */}
        <div style={{ marginTop: 38 }}>
          <SectionHead n="03" title="Kısa Künyeler" />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 14 }}>
            {[0, 1].map((i) => {
              const s = sides[i];
              return (
                <div key={i} style={{ background: C.card, border: `1px solid ${C.hair}`, borderTop: `3px solid ${cols[i]}`, borderRadius: 12, padding: "16px 18px" }}>
                  <div style={{ font: `600 12px ${mono}`, color: cols[i] }}>{names[i].ticker} · {names[i].exchange}</div>
                  <p style={{ font: `400 13.5px/1.6 ${sans}`, color: C.text, margin: "10px 0 14px" }}>{s.b.summary}</p>
                  {[["Piyasa Değeri", s.a.snapshot.marketCap], ["F/K · FD/FAVÖK", `${s.a.snapshot.peRatio} · ${s.a.snapshot.evEbitda}`], ["Anahtar Sürücü", s.a.keyDriver], ["Analist Notu", s.a.snapshot.analystRating], ["Sonraki Bilanço", s.a.snapshot.nextEarnings]].map(([k, v], j) => (
                    <div key={j} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "5px 0", borderTop: j ? `1px solid ${C.hair}` : "none", font: `400 12.5px ${sans}` }}>
                      <span style={{ color: C.textMute }}>{k}</span><span style={{ color: C.text, fontFamily: mono, textAlign: "right" }}>{v}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>

        <div style={{ borderTop: `1px solid ${C.hair}`, paddingTop: 18, marginTop: 34, font: `400 12px/1.6 ${sans}`, color: C.textMute }}>
          Rakamlar yapay zekâ + canlı web aramasıyla üretilmiştir; gecikmeli/hatalı olabilir, teyit edilmelidir. İçerik genel araştırma amaçlıdır, kişiye özel yatırım danışmanlığı veya alım-satım tavsiyesi <b>değildir</b>. "Önde" ifadeleri yalnızca tek tek metriklerin sayısal kıyasıdır; bir hissenin diğerinden iyi bir yatırım olduğu anlamına gelmez.
        </div>
        <div className="no-print" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 22 }}>
          <button onClick={handleExport} style={{ background: C.base, color: C.ink, border: "none", borderRadius: 10, padding: "13px 22px", font: `700 14px ${sans}`, cursor: "pointer" }}>↓ Karşılaştırmayı PDF indir</button>
          <button onClick={onReset} style={{ background: C.ink, color: C.cream, border: "none", borderRadius: 10, padding: "13px 22px", font: `600 14px ${sans}`, cursor: "pointer" }}>← Yeni analiz</button>
        </div>
      </div>
    </div>
  );
}

/* ============================ loading ============================ */
const STAGES = [
  "Güncel piyasa verileri toplanıyor",
  "Temel, makro ve teknik sürücüler işleniyor",
  "Senaryolar ve değerleme kuruluyor",
  "Monte Carlo · 30.000 simülasyon çalışıyor",
];
function Loading({ stage, ticker }) {
  return (
    <div style={{ background: C.ink, minHeight: "100%", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ maxWidth: 440, width: "100%" }}>
        <Eyebrow color={C.base}>Araştırma masası çalışıyor</Eyebrow>
        <h2 style={{ font: `560 28px ${serif}`, color: "#fff", margin: "12px 0 26px" }}>{ticker.toUpperCase()} inceleniyor</h2>
        {STAGES.map((s, i) => {
          const done = i < stage, active = i === stage;
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 0", opacity: i <= stage ? 1 : 0.35 }}>
              <span style={{
                width: 16, height: 16, borderRadius: "50%", flexShrink: 0,
                border: `2px solid ${done ? C.up : active ? C.base : C.inkLine}`,
                background: done ? C.up : "transparent",
                boxShadow: active ? `0 0 0 4px rgba(193,154,65,0.18)` : "none",
                transition: "all .3s",
              }} />
              <span style={{ font: `${active ? 600 : 400} 14px ${sans}`, color: done ? C.creamMute : active ? "#fff" : C.creamMute }}>{s}</span>
            </div>
          );
        })}
        <div style={{ marginTop: 18, height: 3, background: C.inkLine, borderRadius: 3, overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${(stage / STAGES.length) * 100}%`, background: C.base, transition: "width .5s ease" }} />
        </div>
      </div>
    </div>
  );
}

/* ============================ landing ============================ */
function Landing({ onRun, onCompare, error }) {
  const [mode, setMode] = useState("single");
  const [val, setVal] = useState("");
  const [val2, setVal2] = useState("");
  const go = () => {
    if (mode === "single") { if (val.trim()) onRun(val.trim()); }
    else { if (val.trim() && val2.trim()) onCompare(val.trim(), val2.trim()); }
  };
  const chips = ["THYAO", "ASELS", "Apple", "Saudi Aramco", "Nvidia"];
  const Pill = ({ id, children }) => (
    <button onClick={() => setMode(id)} style={{
      background: mode === id ? C.base : "transparent", color: mode === id ? C.ink : C.creamMute,
      border: `1px solid ${mode === id ? C.base : C.inkLine}`, borderRadius: 20, padding: "7px 16px",
      font: `600 12px ${sans}`, cursor: "pointer",
    }}>{children}</button>
  );
  const inputStyle = { flex: "1 1 220px", background: C.ink2, border: `1px solid ${C.inkLine}`, borderRadius: 11, padding: "16px 18px", font: `500 16px ${mono}`, color: "#fff", outline: "none" };
  return (
    <div style={{ background: C.ink, minHeight: "100%", color: C.cream, display: "flex", flexDirection: "column" }}>
      <div style={{ padding: "22px clamp(18px,5vw,56px)", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `1px solid ${C.inkLine}` }}>
        <div style={{ font: `600 15px ${serif}`, color: "#fff", letterSpacing: "0.02em" }}>MERİDYEN<span style={{ color: C.base }}>·</span>VARLIK</div>
        <Eyebrow color={C.creamMute}>Özel Müşteri Araştırma Masası</Eyebrow>
      </div>

      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "40px clamp(18px,5vw,56px)" }}>
        <div style={{ maxWidth: 640, width: "100%" }}>
          <Eyebrow color={C.base}>Kurumsal kalitede · 60 saniyede</Eyebrow>
          <h1 style={{ font: `540 clamp(34px,7vw,58px)/1.05 ${serif}`, color: "#fff", margin: "16px 0 0", fontVariationSettings: "'opsz' 48" }}>
            {mode === "single" ? <>Bir hisse söyleyin.<br /><span style={{ color: C.base }}>Dosyasını</span> hazırlayalım.</> : <>İki hisse.<br /><span style={{ color: C.base }}>Yan yana</span> dosyalayalım.</>}
          </h1>
          <p style={{ font: `400 17px/1.6 ${sans}`, color: C.creamMute, margin: "20px 0 26px", maxWidth: 540 }}>
            {mode === "single"
              ? "Canlı veriyle temel, makro ve teknik analiz; senaryo modellemesi; Monte Carlo olasılık dağılımı ve kademeli giriş çerçevesi — tek bir rapor halinde."
              : "İki hissenin getiri dağılımı tek eksende üst üste; metrik metrik karşılaştırma karnesi ve kısa künyeler — para biriminden bağımsız."}
          </p>

          <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
            <Pill id="single">Tek hisse</Pill>
            <Pill id="compare">İki hisse karşılaştır</Pill>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <input value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} placeholder={mode === "single" ? "Hisse adı veya kodu — örn. THYAO" : "Birinci hisse — örn. THYAO"} style={inputStyle} />
            {mode === "compare" && <input value={val2} onChange={(e) => setVal2(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} placeholder="İkinci hisse — örn. PGSUS" style={inputStyle} />}
            <button onClick={go} style={{ background: C.base, color: C.ink, border: "none", borderRadius: 11, padding: "16px 26px", font: `700 15px ${sans}`, cursor: "pointer", whiteSpace: "nowrap" }}>
              {mode === "single" ? "Araştırmayı başlat" : "Karşılaştır"}
            </button>
          </div>

          {mode === "single" && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
              {chips.map((c) => <button key={c} onClick={() => onRun(c)} style={{ background: "transparent", border: `1px solid ${C.inkLine}`, color: C.creamMute, borderRadius: 20, padding: "6px 14px", font: `500 12px ${mono}`, cursor: "pointer" }}>{c}</button>)}
            </div>
          )}

          {error && <div style={{ marginTop: 20, color: C.down, font: `500 14px ${sans}`, background: "rgba(181,80,47,0.12)", border: `1px solid rgba(181,80,47,0.3)`, borderRadius: 10, padding: "12px 14px" }}>{error}</div>}

          <p style={{ font: `400 12px/1.5 ${sans}`, color: C.creamMute, marginTop: 30, maxWidth: 540, opacity: 0.8 }}>
            Üretilen içerik yapay zekâ kaynaklıdır ve yatırım tavsiyesi değildir. Rakamları işlem öncesi bağımsız doğrulayın.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ============================ root ============================ */
export default function App() {
  const [view, setView] = useState("landing"); // landing | loading | report | compare
  const [stage, setStage] = useState(0);
  const [ticker, setTicker] = useState("");
  const [data, setData] = useState(null);
  const [cmp, setCmp] = useState(null);
  const [error, setError] = useState("");

  // bir adımı çalıştırır; JSON kesik/bozuk gelirse modele "daha kısa tut" diyerek
  // bir kez daha dener — kullanıcı çoğu zaman bunu hiç görmez
  const fetchJSON = async ({ system, user, search }) => {
    try {
      return cleanJSON(await callClaude({ system, user, search }));
    } catch (e1) {
      try {
        const retryUser = user + "\n\nÖNEMLİ: Önceki yanıt kesildi/bozuktu. Şimdi tüm alanları YARIYA indir, çok daha kısa yaz, SADECE tam ve geçerli JSON döndür.";
        return cleanJSON(await callClaude({ system, user: retryUser, search }));
      } catch (e2) {
        throw new Error("Yanıt sürekli kesiliyor. Lütfen tekrar deneyin.");
      }
    }
  };

  const research = async (t) => {
    const a = await fetchJSON({ system: SYS_A, user: `Analiz edilecek hisse: ${t}`, search: true });
    const b = await fetchJSON({ system: SYS_B, user: JSON.stringify(a), search: false });
    const mc = runMonteCarlo(a.scenarios, Number(a.snapshot.price));
    return { a, b, mc };
  };

  const run = async (t) => {
    setTicker(t); setError(""); setView("loading"); setStage(0);
    try {
      setStage(1);
      const r = await research(t);
      setStage(3);
      await new Promise((res) => setTimeout(res, 500));
      setData(r); setView("report");
    } catch (e) {
      setError((e.message || "Rapor oluşturulamadı.") + " (Hisse adını netleştirip tekrar deneyebilirsin.)");
      setView("landing");
    }
  };

  const compare = async (t1, t2) => {
    setTicker(`${t1.toUpperCase()} ↔ ${t2.toUpperCase()}`); setError(""); setView("loading"); setStage(0);
    try {
      setStage(1);
      const L = await research(t1);
      setStage(2);
      const R = await research(t2);
      setStage(3);
      await new Promise((res) => setTimeout(res, 500));
      setCmp({ L, R }); setView("compare");
    } catch (e) {
      setError((e.message || "Karşılaştırma oluşturulamadı.") + " (İki hisse adını da netleştirip tekrar deneyebilirsin.)");
      setView("landing");
    }
  };

  const reset = () => { setData(null); setCmp(null); setView("landing"); };

  return (
    <div style={{ width: "100%", minHeight: "100vh", background: C.ink, fontFamily: sans }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,560;9..144,600&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap');
        * { box-sizing: border-box; } body { margin: 0; }
        input::placeholder { color: ${C.creamMute}; opacity: .7; }
        ::selection { background: ${C.base}; color: ${C.ink}; }
        @media print {
          @page { margin: 12mm; }
          html, body { background: #fff !important; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          .no-print { display: none !important; }
          .report-header-band { break-inside: avoid; }
          .report-body > div { break-inside: avoid; }
        }
      `}</style>
      {view === "landing" && <Landing onRun={run} onCompare={compare} error={error} />}
      {view === "loading" && <Loading stage={stage} ticker={ticker} />}
      {view === "report" && data && <Report a={data.a} b={data.b} mc={data.mc} onReset={reset} />}
      {view === "compare" && cmp && <Compare L={cmp.L} R={cmp.R} onReset={reset} />}
    </div>
  );
}
