// Run at the baseline commit in an isolated Node process. No live clients or billing.
import { Battle } from '../../shared/battle.ts';
import { CAST } from '../../shared/powers.ts';
import { FrameEncoder, packInput, numberedInput, unpackInput, type Input } from '../../shared/protocol.ts';
import { modes, workloads, setup, sample } from '../../shared/test/scenario.ts';
import { visibleFrame } from '../src/visibility.ts';
import { encodeWorld } from '../../shared/snapshot.ts';

const original = Math.random;
console.log('mode,humans,load,steps,roomUp,roomDown,downKbpsEach,roomMBHour,meanBytes,p95Bytes,maxBytes,wsHeaders,rejoinOne,cpuMs,heapDelta');
try {
  for (const mode of modes) for (const full of [false,true]) for (const load of workloads) {
    let state = 2527;
    Math.random = () => (state = (Math.imul(1664525,state)+1013904223)>>>0)/4294967296;
    const config = setup(mode,full);
    const n = config.seats.filter(Boolean).length;
    const enc = Array.from({length:n},()=>new FrameEncoder());
    const heap = process.memoryUsage().heapUsed, start = process.cpuUsage();
    const game = new Battle(0,1,()=>{},CAST,config);
    const sizes:number[]=[];
    let up=0, down=0, headers=0, steps=0;
    for(let frame=0;frame<150 && !game.rank;frame++) {
      const inputs: Record<number,Input>={};
      for(let i=0;i<n;i++) {
        const body = packInput(sample(load,frame,i));
        up+=numberedInput(body,frame+1).length;
        headers+=6;
        inputs[i]=unpackInput(body);
      }
      for(let j=0;j<4 && !game.rank;j++) {
        game.step(1/60,inputs[0],inputs);
        for(const input of Object.values(inputs)) {input.keys=[];input.casts={};}
        steps++;
      }
      const common = mode==='spy'?undefined:encodeWorld(game,0,undefined);
      for(let i=0;i<n;i++) {
        const bytes=enc[i].encode(visibleFrame(game,0,i,common),steps).length;
        sizes.push(bytes);
        headers+=bytes<126?2:4;
        down+=bytes;
      }
    }
    const cpu=process.cpuUsage(start), mem=process.memoryUsage().heapUsed-heap;
    sizes.sort((a,b)=>a-b);
    const rejoin = new FrameEncoder().encode(visibleFrame(game,0,0),steps).length;
    console.log([mode,n,load,steps,up,down,(down*0.48/steps/n).toFixed(3),((up+down)*0.216/steps).toFixed(3),
      (down/sizes.length).toFixed(1),sizes[Math.ceil(.95*sizes.length)-1],sizes.at(-1),headers,rejoin,
      (cpu.user+cpu.system)/1000,mem].join(','));
  }
} finally { Math.random=original; }
