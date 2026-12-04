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
            people.set(seats[i].id,{simulated:true,name:"观众"+(i+1),skin:random(palette.skin.length),
                hair:random(4),dye:random(palette.dye.length),hat:random(3),jersey:random(24),scarf:random(24)});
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
