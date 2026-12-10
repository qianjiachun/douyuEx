class ArenaLocalCrowd {
    constructor(people, ownSeat, effect) {
        this.people=people;
        this.ownSeat=ownSeat;
        this.effect=effect;
        const catalog=Arena_catalog(), palette=catalog.palette, seats=[];
        const random=n=>Math.floor(Math.random()*n);
        for(const block of catalog.blocks){
            const weight=block.tier===0?1.22:block.tier===3?1.12:1;
            for(let id=block.first;id<block.first+block.count;id++)
                if(id!==ownSeat())seats.push({id,rank:Math.random()/weight});
        }
        seats.sort((a,b)=>a.rank-b.rank);
        this.count=Math.min(9800,seats.length-1);
        for(let i=0;i<this.count;i++){
            people.set(seats[i].id,{simulated:true,name:"观众"+(i+1),gender:random(2),skin:random(palette.skin.length),
                hair:random(4),dye:random(palette.dye.length),hat:random(3),glasses:random(4)===0?1+random(2):0,jersey:random(24),scarf:random(24),
                shirtNumber:Arena_randomShirtNumber()});
        }
        this.nextWave=Date.now()+30000+random(25000);
        this.tick=()=>{
            if(!document.hidden)this.event();
            this.timer=setTimeout(this.tick,2000+Math.random()*3900);
        };
        this.timer=setTimeout(this.tick,2300);
    }
    yieldSeat(id){
        const person=this.people.get(id);
        if(!person?.simulated)return;
        const catalog=Arena_catalog(), p=catalog.seat(id);
        let best=null,min=Infinity;
        for(let i=0;i<catalog.capacity;i++){
            if(this.people.has(i))continue;
            const q=catalog.seat(i);
            const distance=(q.x-p.x)**2+(q.y-p.y)**2+(q.z-p.z)**2+(p.block===q.block?0:25);
            if(distance<min){best=i;min=distance;}
        }
        if(best!==null)this.people.set(best,person);
        this.people.delete(id);
    }
    wave(id){
        this.nextWave=Date.now()+35000+Math.random()*35000;
        this.effect(id,"wave",0,Math.random()<.5?-1:1);
    }
    lightwave(id){
        this.effect(id,"lightwave",0);
        const c=Arena_catalog(), origin=c.seat(id);
        for(const block of c.blocks){
            const offset=Math.floor(Math.random()*block.count);
            for(let n=0;n<3;n++){
                const seat=block.first+(offset+n)%block.count;
                if(!this.people.get(seat)?.simulated)continue;
                const angle=c.seat(seat).angle-origin.angle;
                const delay=((angle+2*Math.PI)%(2*Math.PI))*800+Math.random()*450;
                this.effect(seat,"lightjoin",-delay);
            }
        }
    }
    nearbyVoices(id) {
        const catalog=Arena_catalog(),own=catalog.seat(id);
        if(this.voiceSeat!==id){
            const distance=p=>Math.hypot(p.x-own.x,p.y-own.y,p.z-own.z);
            const sections=catalog.blocks.map(block=>({block,
                distance:block===own.block?0:distance(catalog.point(block,.5,.5))}));
            sections.sort((a,b)=>a.distance-b.distance);
            const neighbors=[];
            for(const {block} of sections.slice(0,4)){
                for(let n=block.first;n<block.first+block.count;n++){
                    if(n===id)continue;
                    const d=distance(catalog.seat(n));
                    if(d<14)neighbors.push({id:n,distance:d});
                }
            }
            this.voiceSeats=neighbors.sort((a,b)=>a.distance-b.distance).slice(0,120);
            this.distantBlocks=sections.filter(section=>section.distance>35 && section.block.count>=24);
            this.voiceSeat=id;
        }
        const occupied=s=>this.people.get(s.id)?.simulated;
        // A group answers from one distant stand, so their voices carry together.
        const near=this.voiceSeats.filter(occupied),far=[];
        const section=this.distantBlocks[Math.floor(Math.random()*this.distantBlocks.length)];
        if(section){
            const block=section.block;
            for(let id=block.first;id<block.first+block.count;id++){
                if(this.people.get(id)?.simulated)far.push({id});
            }
        }
        const voices=[],total=31;
        function sample(seats,count){
            for(let i=0;i<count;i++){
                const start=Math.floor(i*seats.length/count),end=Math.floor((i+1)*seats.length/count);
                const s=seats[start+Math.floor(Math.random()*(end-start))];
                voices.push({id:s.id,delay:(seats===far?.13:.025)+Math.random()*.18,gain:.70+Math.random()*.27,rate:.975+Math.random()*.05});
            }
        }
        sample(near,Math.min(near.length,total-Math.min(12,far.length)));
        sample(far,Math.min(far.length,total-voices.length));
        return voices;
    }
    groupThrow(kind) {
        const catalog=Arena_catalog(),stands=Array.from({length:8},()=>[]);
        for(const id of this.people.keys()){
            if(this.people.get(id).simulated)stands[catalog.blockAt(id).side].push(id);
        }
        for(const stand of stands){
            for(let n=0;n<3 && stand.length;n++){
                const [id]=stand.splice(Math.floor(Math.random()*stand.length),1);
                this.effect(id,kind,-Math.random()*350);
            }
        }
    }
    denseThrow(kind) {
        const seats=[];
        for(const [id,person] of this.people)if(person.simulated)seats.push(id);
        const count=Math.min(96,seats.length);
        let launched=0;
        for(let i=0;i<count;i++){
            const selected=i+Math.floor(Math.random()*(seats.length-i));
            [seats[i],seats[selected]]=[seats[selected],seats[i]];
            if(this.effect(seats[i],kind,0)===true)launched++;
        }
        return launched;
    }
    event(){
        const catalog=Arena_catalog(),own=this.ownSeat(), home=catalog.blockAt(own);
        const choice=Math.random();
        let blocks=catalog.blocks;
        if(home && choice<.5)blocks=[home];
        else if(home && choice<.8)blocks=blocks.filter(b=>b.side===(home.side+4)%8);
        const block=blocks[Math.floor(Math.random()*blocks.length)];
        const anchor=block===home&&choice<.5?own:block.first+Math.floor(Math.random()*block.count);
        if(Date.now()>=this.nextWave && this.people.get(anchor)?.simulated){this.wave(anchor);return;}
        const kind=choice<.5?"clap":"scarf",spread=kind==="clap"?4:block.columns*2;
        for(let i=Math.max(block.first,anchor-spread);i<Math.min(block.first+block.count,anchor+spread+1);i++){
            if(this.people.get(i)?.simulated && Math.random()<.8)this.effect(i,kind,Math.random()*270);
        }
    }
    close(){clearTimeout(this.timer);}
}
