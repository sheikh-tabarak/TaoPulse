import test from "node:test"
import assert from "node:assert/strict"
import { depthAction, quotes, ofiStep, normOfi, flow, bidDepth, sweep, buyLimitTicks, fitLine,
         volumeToxicity, netBp, firstExit, netEdge } from "./signals.ts"
const x={bid:100,ask:102,qb:7,qa:3}
const close=(a:number,b:number)=>assert(Math.abs(a-b)<1e-8)
test("depth gaps and overlap",()=>{
  assert.equal(depthAction(100n,98n,100n),"ignore")
  assert.equal(depthAction(100n,100n,102n),"apply")
  assert.equal(depthAction(100n,102n,103n),"gap")
})
test("top and invalid book",()=>{
  close(quotes(x).weightedMid,101.4)
  assert.throws(()=>quotes({...x,bid:103}))
})
test("OFI equals bid change minus ask change at same prices",()=>{
  const y={...x,qb:11,qa:2}
  assert.equal(ofiStep(x,y),5)
  assert.equal(normOfi([x,y]),1)
  assert.equal(ofiStep(x,{...x,bid:101,ask:103}),10)
  assert.equal(ofiStep(x,{...x,bid:99,ask:101}),-10)
})
test("taker direction",()=>{
  assert.deepEqual(flow([{p:10,q:2,m:true},{p:10,q:3,m:false}]),{quote:50,delta:10,imbalance:.2})
  assert.equal(flow([]).imbalance,null)
})
test("bid depth ignores gaps, uses prices",()=>{
  assert.equal(bidDepth([[10,1],[9.8,2],[9.7,4]],.1,3),29.6)
})
test("cost of walking the book",()=>{
  assert.equal(sweep("BUY",[[1,1],[2,3]],2).vwap,1.5)
  assert.deepEqual(sweep("SELL",[[2,1],[1,3]],2,1.5),{filled:1,worst:2,vwap:null})
  assert.throws(()=>sweep("SELL",[[2,1],[3,2]],2))
})
test("integer price cap never rounds up",()=>{
  assert.equal(buyLimitTicks(1778n,1779n,6n),1779n)
  assert.equal(buyLimitTicks(1778n,1779n,2n),1778n)
})
test("impact regression handles constant flow",()=>{
  assert.deepEqual(fitLine([-1,0,1],[-1,1,3]),{slope:2,intercept:1})
  assert.equal(fitLine([1,1],[1,2]),null)
})
test("bucket splitting excludes incomplete tail",()=>{
  close(volumeToxicity([{p:10,q:3,m:true},{p:10,q:2,m:false}],2,2)!,0.5)
  assert.equal(volumeToxicity([],2,2),null)
})
test("round trip net",()=>{
  close(netBp(100,100*(1.00075/.99925),7.5,7.5),0)
})
test("policy clock, stop overshoot and trail",()=>{
  const p=[{ms:1,net:-20},{ms:2,net:80},{ms:3,net:40},{ms:4,net:-110}]
  assert.equal(firstExit(p,0,4,{tp:60,stop:70})?.reason,"target")
  assert.equal(firstExit(p,0,4,{stop:70})?.net,-110)
  assert.equal(firstExit(p,0,4,{arm:50,giveback:30})?.reason,"trail")
  assert.equal(firstExit(p,0,3,{})?.reason,"time")
  assert.equal(firstExit(p,0,5,{}),null)
  assert.throws(()=>firstExit(p,0,2.5,{}))
})
test("edge is per opportunity",()=>{
  close(netEdge(.5,.6,100,50,5),15)
  assert.throws(()=>netEdge(2,.7,100,50,5))
})
