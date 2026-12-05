// Run against a dedicated loopback server. Receiver workers keep the load generator
// and latency probes independent of a single JS event loop.
import assert from "node:assert/strict";
import os from "node:os";
import {fork} from "node:child_process";
import {Worker, isMainThread, workerData, parentPort} from "node:worker_threads";
import {once} from "node:events";
import {setTimeout as delay} from "node:timers/promises";
import {WebSocket} from "ws";
import createVenue from "./venue.cjs";

const wire=createVenue();
function decode(raw,binary){
    return binary ? wire.decodeReactions(new DataView(raw.buffer,raw.byteOffset,raw.byteLength)) : JSON.parse(raw);
}
async function receive(){
    const {url,index,workers,total,shared}=workerData;
    const stamps=new Float64Array(shared), clients=new Map(),hist=new Uint32Array(10001);
    let bytes=0,closed=0,active=false,samples=0,burstSamples=0,burstMax=0;
    async function join(id){
        const ip = "2001:db8::" + (Math.floor(id / 30) + 1).toString(16);
        const ws = new WebSocket(url, { perMessageDeflate: false, headers: { "X-Real-IP": ip } });
        const c={ws,frames:0,events:0,wireEvents:0};
        ws.on("error",()=>{});ws.on("close",()=>closed++);
        await once(ws,"open");
        ws.send(JSON.stringify({type:"join",version:3,profile:{name:"观众"+id,jersey:id%24}}));
        const [raw]=await once(ws,"message");
        assert.equal(JSON.parse(raw).type,"snapshot");
        clients.set(id,c);
        ws.on("message",(raw,binary)=>{
            if(!active)return;
            if(!binary)return;
            c.frames++;bytes+=raw.length;c.wireEvents+=(raw.length-14)/5;
            if(id!==index && id!==total-1)return;
            const packet=decode(raw,binary);
            for(const [seat] of packet.events||[]){
                c.events++;
                const latency=Math.max(0,Date.now()-stamps[seat]);
                if(stamps[total+seat]){burstSamples++;burstMax=Math.max(burstMax,latency);}
                else {hist[Math.min(latency,10000)]++;samples++;}
            }
        });
    }
    parentPort.on("message",async m=>{
        try{
            if(m.op==="join"){
                const ids=[];
                for(let i=index;i<m.n;i+=workers)if(!clients.has(i))ids.push(i);
                for(let i=0;i<ids.length;i+=12)await Promise.all(ids.slice(i,i+12).map(join));
            }
            if(m.op==="claim"||m.op==="react"){
                for(let j=0;j<m.n;j++){
                    const id=(m.start+j)%total,c=clients.get(id);
                    if(!c)continue;
                    if(m.op==="claim")c.ws.send(JSON.stringify({type:"claim",seat:id}));
                    else {
                        stamps[id]=Date.now();stamps[total+id]=Number(m.burst);
                        const n=m.start+j;
                        c.ws.send(JSON.stringify({type:"react",kind:n%5000===0?"wave":n%2?"scarf":"clap"}));
                    }
                }
            }
            if(m.op==="start")active=true;
            if(m.op==="stats" || m.op==="end"){
                const list=[...clients.values()],frames=list.map(c=>c.frames);
                const totals=list.map(c=>c.wireEvents);
                return parentPort.postMessage({bytes,closed,min:Math.min(...frames),max:Math.max(...frames),
                    minEvents:Math.min(...totals),maxEvents:Math.max(...totals),
                    hist:m.op==="end"?Array.from(hist):null,samples,burstSamples,burstMax,
                    events:[...clients].filter(([id])=>id===index||id===total-1).map(([,c])=>c.events)});
            }
            if(m.op!=="react")parentPort.postMessage("ok");
        }catch(e){throw e;}
    });
}
async function run(){
    const total=Number(process.env.ARENA_TEST_CLIENTS||10000),seconds=Number(process.env.ARENA_TEST_SECONDS||1800);
    assert(Number.isInteger(total)&&total>=32&&total<=10000);assert(seconds>0);
    const proc = fork(new URL("./server.mjs", import.meta.url), [], {
        silent: true,
        env: { ...process.env, ARENA_CAPACITY: String(total), PORT: "0", ARENA_HOST: "127.0.0.1", ARENA_TRUST_PROXY: "1" }
    });
    const workers=[],stats=[];
    try{
        const [line]=await once(proc.stdout,"data");
        const url="ws://127.0.0.1:"+String(line).trim().split(":").at(-1)+"/arena/ws?room=6657";
        const count=Math.min(6,Math.max(2,Math.floor(os.cpus().length/3))), shared=new SharedArrayBuffer(16*total);
        for(let index=0;index<count;index++)workers.push(new Worker(new URL(import.meta.url),{workerData:{url,index,workers:count,total,shared}}));
        const request=m=>Promise.all(workers.map(async w=>{const reply=once(w,"message");w.postMessage(m);return (await reply)[0];}));
        console.log(JSON.stringify({cpu:os.cpus()[0].model,cores:os.cpus().length,ramGiB:Math.round(os.totalmem()/2**30),node:process.version,total,seconds,workers:count}));
        for(const n of new Set([Math.min(1000,total),Math.min(5000,total),total])){
            await request({op:"join",n});console.log("connected",n);
        }
        const overflow = new WebSocket(url, { headers: { "X-Real-IP": "2001:db8::ffff" } });
        overflow.on("open", () => overflow.send('{"type":"join","version":3}'));
        const [code]=await once(overflow,"close");assert.equal(code,4001);console.log("overflow",code);
        for(let start=0;start<total;start+=100){
            await request({op:"claim",start,n:Math.min(100,total-start)});await delay(240);
        }
        await delay(3000);await request({op:"start"});
        let issued=0,prevBytes=0,prev=Date.now(),next=prev;
        const start=prev;
        while(Date.now()-start<seconds*1000){
            const elapsed=Date.now()-start,burst=elapsed>=15000&&elapsed<18000;
            const n=Math.min(burst?100:10,Math.max(1,Math.floor(total/10)));
            workers.forEach(w=>w.postMessage({op:"react",start:issued,n,burst}));issued+=n;
            if(Date.now()-prev>=30000){
                const serverReply=once(proc,"message");proc.send("metrics");
                const [info,clients]=await Promise.all([serverReply,request({op:"stats"})]);
                const bytes=clients.reduce((a,c)=>a+c.bytes,0);
                const s={...info[0],mbps:(bytes-prevBytes)*8/(Date.now()-prev)/1000};
                console.log("steady",Math.round(elapsed/1000),JSON.stringify(s));stats.push(s);prevBytes=bytes;prev=Date.now();
            }
            next=Math.max(next+100,Date.now());await delay(Math.max(0,next-Date.now()));
        }
        let reports;
        for(let end=Date.now()+20000;;){
            reports=await request({op:"end"});
            if(reports.every(r=>r.minEvents===issued&&r.maxEvents===issued)||Date.now()>end)break;
            await delay(250);
        }
        const hist=reports[0].hist.map((_,i)=>reports.reduce((sum,r)=>sum+r.hist[i],0));
        let remain=reports.reduce((s,r)=>s+r.samples,0)*.95;
        const p95ms=hist.findIndex(n=>(remain-=n)<=0);
        const summary={total,seconds,issued,closed:reports.reduce((s,r)=>s+r.closed,0),p95ms,
            burstSamples:reports.reduce((s,r)=>s+r.burstSamples,0),burstMaxMs:Math.max(...reports.map(r=>r.burstMax)),
            minFrames:Math.min(...reports.map(r=>r.min)),maxFrames:Math.max(...reports.map(r=>r.max)),
            minEvents:Math.min(...reports.map(r=>r.minEvents)),maxEvents:Math.max(...reports.map(r=>r.maxEvents)),sampledEvents:reports.flatMap(r=>r.events)};
        console.log(JSON.stringify(summary));assert.equal(summary.closed,0);assert.equal(summary.minFrames,summary.maxFrames);
        assert.equal(summary.minEvents,issued);assert.equal(summary.maxEvents,issued);
        assert(summary.sampledEvents.every(n=>n===issued));assert(p95ms<=300,"normal action P95 exceeds 300 ms");
    }finally{await Promise.all(workers.map(w=>w.terminate()));proc.kill();}
}
if(isMainThread)await run();else await receive();
