import type { CandleBar } from '@/shared/binance/types';
import type { Technical } from './studyCatalog';

export type Curve = { name: string; values: number[]; color: 'ai'|'buy'|'sell'|'warning'|'text'; histogram?: boolean };
function rolling(input: number[], n: number, reduce: (values: number[])=>number) {
  return input.map((_, i) => i+1 < n ? NaN : reduce(input.slice(i+1-n, i+1)));
}
const mean = (arr:number[]) => arr.reduce((a,b)=>a+b,0)/arr.length;
function smooth(input: number[], n: number, alpha = 2/(n+1)) {
  let prev = 0, count = 0;
  return input.map(value => {
    if (!Number.isFinite(value)) return NaN;
    count++;
    if (count <= n) {
      prev += value/n;
      return count === n ? prev : NaN;
    }
    prev += (value-prev)*alpha;
    return prev;
  });
}

export function calculate(id: Technical, bars:readonly CandleBar[]): Curve[] {
  const c = bars.map(b=>b.close);
  const delta = c.map((v,i)=>v-c[i-1]);
  function curve(name:string, values:number[], color:Curve['color'], histogram=false):Curve {
    return {name,values,color,histogram};
  }
  switch(id) {
    case 'ma': return [5,20,60].map((n,i)=>curve('MA'+n,rolling(c,n,mean),i===0?'warning':i===1?'ai':'buy'));
    case 'ema': return [curve('EMA12',smooth(c,12),'warning'),curve('EMA26',smooth(c,26),'ai')];
    case 'boll': {
      const m = rolling(c,20,mean);
      const width = rolling(c,20,arr=>{
        const mid = mean(arr);
        return 2*Math.sqrt(mean(arr.map(v=>(v-mid)**2)));
      });
      return [curve('上轨',m.map((v,i)=>v+width[i]),'ai'),curve('中轨',m,'warning'),curve('下轨',m.map((v,i)=>v-width[i]),'ai')];
    }
    case 'donchian': return [
      curve('高',rolling(bars.map(b=>b.high),20,arr=>Math.max(...arr)),'buy'),
      curve('低',rolling(bars.map(b=>b.low),20,arr=>Math.min(...arr)),'sell'),
    ];
    case 'vwap': {
      let day = -1, volume = 0, sum = 0;
      return [curve('VWAP',bars.map(b=>{
        if (Math.floor(b.time/86400)!==day) {
          day = Math.floor(b.time/86400); volume=0; sum=0;
        }
        volume += b.volume;
        sum += (b.high+b.low+b.close)/3*b.volume;
        return volume ? sum/volume : NaN;
      }),'warning')];
    }
    case 'macd': {
      const slow = smooth(c,26);
      const dif = smooth(c,12).map((v,i)=>v-slow[i]);
      const dea = smooth(dif,9);
      return [curve('柱',dif.map((v,i)=>v-dea[i]),'buy',true),curve('DIF',dif,'ai'),curve('DEA',dea,'warning')];
    }
    case 'rsi': {
      const up = smooth(delta.map(d=>Math.max(d,0)),14,1/14);
      const down = smooth(delta.map(d=>Math.max(-d,0)),14,1/14);
      return [curve('RSI14',up.map((gain,i)=>gain+down[i]===0?50:100*gain/(gain+down[i])),'ai')];
    }
    case 'atr': {
      const tr = bars.map((b,i)=>Math.max(b.high,c[i-1]??b.high)-Math.min(b.low,c[i-1]??b.low));
      return [curve('ATR14',smooth(tr,14,1/14),'warning')];
    }
    case 'obv': {
      let value=0;
      return [curve('OBV',bars.map((b,i)=>value+=i?Math.sign(delta[i])*b.volume:0),'buy')];
    }
    case 'kdj': {
      const high = rolling(bars.map(b=>b.high),9,a=>Math.max(...a));
      const low = rolling(bars.map(b=>b.low),9,a=>Math.min(...a));
      let k=50,d=50;
      const ks = c.map((v,i)=>{
        if (i<8) return NaN;
        const rsv = high[i]===low[i] ? 50 : 100*(v-low[i])/(high[i]-low[i]);
        return k=(2*k+rsv)/3;
      });
      const ds = ks.map(v=>Number.isFinite(v) ? d=(2*d+v)/3 : NaN);
      return [curve('K',ks,'ai'),curve('D',ds,'warning'),curve('J',ks.map((v,i)=>3*v-2*ds[i]),'buy')];
    }
  }
}
