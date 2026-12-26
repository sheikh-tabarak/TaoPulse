// Research functions. Time in ms, money in USDT, returns in bp.
// No live connection or order placement. Require prevalidated gap-free inputs.
export type Top = Readonly<{ bid: number, ask: number, qb: number, qa: number }>
export type Level = readonly [number, number] // price, base quantity
export type Print = { p: number, q: number, m: boolean } // buyer is maker
const pos = (v: number) => Number.isFinite(v) && v > 0
function valid(b: Top) {
  if (![b.bid,b.ask,b.qb,b.qa].every(pos) || b.bid >= b.ask) throw Error("Bad book")
}
export function changeBp(newValue: number, oldValue: number) {
  if (!pos(newValue) || !pos(oldValue)) throw Error("Nonpositive price or quantity")
  return 1e4 * (newValue / oldValue - 1)
}
// For a synced Spot book only. Discard local state and resnapshot on "gap".
export function depthAction(last: bigint, U: bigint, u: bigint) {
  if (U > u) throw Error("Invalid update interval")
  return u <= last ? "ignore" : U > last + 1n ? "gap" : "apply"
}
export function quotes(b: Top) {
  valid(b)
  const mid = (b.ask+b.bid)/2
  return { mid, spreadBp: 1e4*(b.ask-b.bid)/mid,
    weightedMid: (b.ask*b.qb+b.bid*b.qa)/(b.qa+b.qb) }
}
// Cont, Kukanov and Stoikov at successive observed tops. A batched feed is a proxy.
export function ofiStep(x: Top, y: Top) {
  valid(x)
  valid(y)
  return (y.bid >= x.bid ? y.qb : 0) - (y.bid <= x.bid ? x.qb : 0)
       - (y.ask <= x.ask ? y.qa : 0) + (y.ask >= x.ask ? x.qa : 0)
}
export function normOfi(tops: Top[]) {
  if (tops.length < 2) return null
  let num=0, den=0
  for (let i=1;i<tops.length;i++) {
    num += ofiStep(tops[i-1],tops[i])
    den += (tops[i-1].qb+tops[i-1].qa)/2
  }
  return num*(tops.length-1)/den
}
export function flow(ts: Print[]) {
  let quote=0, delta=0
  for (const t of ts) {
    if (!pos(t.p) || !pos(t.q) || typeof t.m !== "boolean") throw Error("Bad trade")
    quote += t.p*t.q
    delta += (t.m ? -1 : 1)*t.p*t.q
  }
  return {quote, delta, imbalance: quote > 0 ? delta/quote : null}
}
// Sum displayed notional over the first n ticks, best bid included.
// Missing price levels in a synced book have zero size.
export function bidDepth(bids: Level[], tick: number, n: number) {
  if (!pos(tick) || !Number.isSafeInteger(n) || n<=0 || !bids.length) throw Error("Bad band")
  let d=0, prev=Infinity
  for (const [p,q] of bids) {
    if (!pos(p) || !pos(q) || p>=prev) throw Error("Bad bid")
    if ((bids[0][0]-p)/tick > n-0.5) break
    d+=p*q
    prev=p
  }
  return d
}
// Quote-only depth simulation. A null VWAP rejects insufficient depth.
// Displayed size can disappear. This is not a guarantee or a fill model.
export function sweep(side: "BUY"|"SELL", levels: Level[], qty: number, limit?: number) {
  if (!pos(qty) || (limit!==undefined && !pos(limit))) throw Error("Bad order")
  let open=qty, value=0, prev=side==="BUY" ? 0 : Infinity, worst: number|null=null
  for (const [p,q] of levels) {
    if (!pos(p) || !pos(q) || (side==="BUY" ? p<=prev : p>=prev)) throw Error("Bad depth")
    if (limit!==undefined && (side==="BUY" ? p>limit : p<limit)) break
    const take=Math.min(q,open)
    value+=p*take
    open-=take
    prev=worst=p
    if (open<=qty*1e-12) { open=0; break }
  }
  return { filled:qty-open, worst, vwap:open===0 ? value/qty : null }
}
// BUY maximum allowed ticks against a fixed decision mid in half-ticks.
// Example: bid=1778 ticks, ask=1779 ticks. 6 bp ceiling -> 1779 ticks.
export function buyLimitTicks(bid: bigint, ask: bigint, wholeBp: bigint) {
  if (bid<=0n || ask<=bid || wholeBp<0n) throw Error("Bad tick input")
  return (bid+ask)*(10000n+wholeBp)/20000n
}
// Empirical linear impact or BTC beta. Feed matched, pre-event observations only.
export function fitLine(x: number[], y: number[]) {
  if (x.length!==y.length || x.length<2 || !x.every(Number.isFinite) || !y.every(Number.isFinite))
    throw Error("Bad regression input")
  const mean=(a:number[])=>a.reduce((s,v)=>s+v,0)/a.length
  const a=mean(x), b=mean(y)
  let xy=0, xx=0
  for (let i=0;i<x.length;i++) { xy+=(x[i]-a)*(y[i]-b); xx+=(x[i]-a)**2 }
  if (!xx) return null
  const slope=xy/xx
  return {slope, intercept:b-slope*a}
}
// Signed-trade VPIN variant. Split TAO trades across equal base-volume buckets.
export function volumeToxicity(trades: Print[], volume:number, n:number) {
  if (!pos(volume) || !Number.isSafeInteger(n) || n<1) throw Error("Bad bucket")
  let used=0, delta=0
  const buckets:number[]=[]
  for (const t of trades) {
    if (!pos(t.q) || typeof t.m!=="boolean" || t.q/volume>1e6) throw Error("Bad trade or bucket")
    let q=t.q
    while (q>0) {
      const part=Math.min(volume-used,q)
      used+=part
      delta+=t.m ? -part : part
      q-=part
      if (used>=volume*(1-1e-12)) {
        buckets.push(Math.abs(delta)/volume)
        used=delta=0
      }
    }
  }
  return buckets.length<n ? null : buckets.slice(-n).reduce((s,v)=>s+v,0)/n
}
// When commissions paid separately in quote-equivalent value at each fill.
// For other fee assets use the actual balance changes, including base quantity lost.
export function netBp(buy:number,sell:number,buyFeeBp:number,sellFeeBp:number) {
  if (![buy,sell].every(pos) || ![buyFeeBp,sellFeeBp].every(v=>Number.isFinite(v)&&v>=0&&v<1e4))
    throw Error("Bad net inputs")
  return changeBp(sell*(1-sellFeeBp/1e4),buy*(1+buyFeeBp/1e4))
}
export type Mark = {ms:number, net:number} // net bp from executable bid VWAP for full inventory
export type Policy = {tp?:number, stop?:number, arm?:number, giveback?:number}
// First exit decision only. Actual label must be based on a later simulated fill.
// Insert a timer mark exactly at deadline with a fresh book. Gaps require a separate risk path.
export function firstExit(path:Mark[],entryMs:number,deadlineMs:number,p:Policy) {
  if (!(deadlineMs>entryMs) || !Object.values(p).every(pos) ||
      ((p.arm===undefined)!==(p.giveback===undefined))) throw Error("Bad policy")
  let last=entryMs, peak=-Infinity
  for (const m of path) {
    if (!Number.isFinite(m.ms) || m.ms<last || !Number.isFinite(m.net)) throw Error("Bad mark")
    if (m.ms>deadlineMs) throw Error("Missing deadline mark")
    last=m.ms
    peak=Math.max(peak,m.net)
    if (p.stop!==undefined && m.net<=-p.stop) return {...m,reason:"stop"}
    if (p.tp!==undefined && m.net>=p.tp) return {...m,reason:"target"}
    if (p.arm!==undefined && p.giveback!==undefined && peak>=p.arm && peak-m.net>=p.giveback)
      return {...m,reason:"trail"}
    if (m.ms===deadlineMs) return {...m,reason:"time"}
  }
  return null // incomplete observation, never assume flat P&L
}
// Out-of-fold conditional payoffs in net bp, loss is a positive magnitude.
// Zero P&L for skips. The reserve and opportunity cost are per intended signal.
export function netEdge(fill:number, winGivenFill:number, gain:number, loss:number,
                        reserve:number, opportunityCost=0) {
  if (![fill,winGivenFill].every(v=>v>=0&&v<=1) || ![gain,loss,reserve,opportunityCost].every(v=>Number.isFinite(v)&&v>=0))
    throw Error("Bad inputs")
  return fill*(winGivenFill*gain-(1-winGivenFill)*loss)-reserve-opportunityCost
}
