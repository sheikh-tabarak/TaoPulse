// Run with Node 24. No dependencies, keys, network or orders.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { changeBp } from './signals.ts'
const base = new URL('./',import.meta.url)
function parse(name:string) {
  return readFileSync(new URL('data/'+name+'.csv',base),'utf8').trim().split(/\r?\n/).slice(1)
    .map(row=>row.split(',').map(Number))
}
function candles(name:string) {
  const raw=parse(name)
  return raw.map(([time,open,high,low,close,qty,quote,trades,buyQty,buyQuote],j)=>{
    assert(time>(raw[j-1]?.[0]??0) && high>=Math.max(open,close) && low<=Math.min(open,close))
    assert(quote>=buyQuote && qty>=buyQty && buyQuote>=0 && buyQty>=0 && trades>=0)
    return {time,open,high,low,close,qty,quote,trades,buyQty,buyQuote}
  })
}
type Bar=ReturnType<typeof candles>[number]
function index(a:Bar[]) {return new Map(a.map(b=>[b.time,b]))}
function signPct(b:Bar){return b.quote ? 100*(2*b.buyQuote/b.quote-1) : null}
const m=60000, start=Date.parse("2026-12-01T00:00:00Z")
const spot=candles("TAO_1m"), btc=index(candles("BTC_1m")), perp=index(candles("TAOperp_1m"))
const seconds=index(candles("TAO_1s")), oi=parse("OI"), funding=parse("funding")
assert.equal(spot.length,36016)
for (const [i,b] of spot.entries()) {
  assert.equal(b.time,start+(i-1)*m)
  assert(Math.abs(b.close*10-Math.round(b.close*10))<1e-6)
  assert(Math.abs(b.open*10-Math.round(b.open*10))<1e-6)
  if (seconds.has(b.time+59000)) {
    assert.equal(seconds.get(b.time+59000)?.close,b.close)
    const secs=Array.from({length:60},(_,j)=>seconds.get(b.time+1000*j)!)
    assert.equal(secs.reduce((s,e)=>s+e.trades,0),b.trades)
    assert(Math.abs(secs.reduce((s,e)=>s+e.quote,0)-b.quote)<1e-4)
  }
}
function printFrom(t:number) {
  for(let dt=0;dt<30000;dt+=1000) {
    const x=seconds.get(t+dt)
    if(!x) return null
    if(x.trades>0) return x
  }
  return null
}
const round=(v:number)=>Math.round(v*10000)/10000
const iso=(t:number)=>new Date(t).toISOString().slice(0,19)+"Z"
function build(method:"cc"|"oc"){
  const out=[]
  let last=-Infinity
  for (let i=1;i<=36000;i++) {
    const b=spot[i], t=b.time, td=t+m
    const ref=method==="cc"?spot[i-1].close:b.open
    if (1000*Math.round(b.close*10)>988*Math.round(ref*10)) continue
    const first=t-last>15*m
    last=t
    const a=btc.get(t)!, f=perp.get(t)!
    const o=oi.filter(x=>x[0]<td).at(-1)!
    assert(td-o[0]<=5*m)
    const oldOi=oi.find(x=>x[0]===o[0]-5*m)!
    const lastFund=funding.filter(x=>x[0]<td).at(-1)!
    assert(td-lastFund[0]<12*3600*1000)
    const byClose=(h:number)=>changeBp(spot[i+h].close,b.close)-15
    const delayed=(h:number)=>{
      const entry=printFrom(td+2000), exit=printFrom(td+2000+h*m)
      return entry&&exit ? changeBp(exit.open,entry.open)-15 : null
    }
    out.push({method,bar_open_utc:iso(t),boundary_utc:iso(td),first_in_episode:Number(first),
      reference:ref,close:b.close,flush_bp:changeBp(b.close,ref),
      btc_cc1_bp:changeBp(a.close,btc.get(t-m)!.close),btc_cc5_bp:changeBp(a.close,btc.get(t-5*m)!.close),
      spot_signed_quote_pct:signPct(b),perp_signed_quote_pct:signPct(f),
      perp_last_vs_spot_last_bp:changeBp(f.close,b.close),
      oi_end_utc:iso(o[0]),oi_change5_bp:changeBp(o[1],oldOi[1]),
      funding_last_utc:iso(lastFund[0]),funding_last_bp:lastFund[1]*1e4,
      close5_bp:byClose(5),close10_bp:byClose(10),close15_bp:byClose(15),
      delay5_bp:delayed(5),delay10_bp:delayed(10),delay15_bp:delayed(15)})
  }
  return out
}
const all=[...build('cc'),...build('oc')]
const records=[Object.keys(all[0]).join(','),...all.map(r=>Object.values(r).map(v=>typeof v==="number"?round(v):v).join(','))]
const summary=["method,scope,proxy,minutes,n_signals,n_priced,net_positive,mean_net_bp,median_net_bp,min_net_bp,max_net_bp"]
for (const method of ['cc','oc']) for (const scope of ['all','first']) {
  const arr=all.filter(r=>r.method===method && (scope==='all'||r.first_in_episode))
  for (const key of ['close5_bp','close10_bp','close15_bp','delay5_bp','delay10_bp','delay15_bp'] as const) {
    const xs=arr.map(r=>r[key]).filter((x):x is number=>x!==null).sort((a,b)=>a-b)
    const n=xs.length, med=(xs[Math.floor((n-1)/2)]+xs[Math.floor(n/2)])/2
    summary.push([method,scope,key.slice(0,5),key.slice(5,-3),arr.length,n,xs.filter(v=>v>0).length,
      ...[xs.reduce((s,v)=>s+v,0)/n,med,xs[0],xs[n-1]].map(round)].join(','))
  }
}
console.log(summary.join('\n'))
if (process.argv.includes('--write')) {
  writeFileSync(new URL('events.csv',base),records.join('\n')+'\n')
  writeFileSync(new URL('summary.csv',base),summary.join('\n')+'\n')
} else {
  assert.equal(readFileSync(new URL('events.csv',base),'utf8'),records.join('\n')+'\n')
  assert.equal(readFileSync(new URL('summary.csv',base),'utf8'),summary.join('\n')+'\n')
  console.log("Reproduced both CSV files.")
}
