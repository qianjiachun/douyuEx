const ArenaMaleOhSamples=["__DOUYUEX_OH_MALE_01__","__DOUYUEX_OH_MALE_02__","__DOUYUEX_OH_MALE_03__"];
const ArenaFemaleOhSample="__DOUYUEX_OH_HIGH__";

class ArenaVoices {
    constructor(enabled=true) {
        this.enabled=enabled;
        this.sections=new Map();
        this.sources=new Set();
        this.nextMale=0;
        this.seat=null;
        this.ear={x:0,y:8,z:0};
        this.syncVolume=()=>{
            if(!this.output)return;
            this.output.gain.value=this.enabled && this.video && !this.video.muted ? this.video.volume*.53 : 0;
            if(!this.output.gain.value)this.stop();
        };
    }
    setEnabled(enabled) {
        this.enabled=enabled;
        this.syncVolume();
    }
    bindVideo(video) {
        if(this.video===video)return;
        this.video?.removeEventListener("volumechange",this.syncVolume);
        this.video=video;
        video?.addEventListener("volumechange",this.syncVolume);
        this.syncVolume();
    }
    listen(position,seat,basis) {
        this.seat=seat;
        const {x,y,z}=this.ear={x:position.x,y:position.y+(seat===null?0:1.35),z:position.z};
        const listener=this.context?.listener;
        if(!listener)return;
        // The camera's local -Z points forward and +Y points up.
        const angle=position.angle||0;
        const fx=basis?-basis[8]:-Math.sin(angle),fy=basis?-basis[9]:0,fz=basis?-basis[10]:-Math.cos(angle);
        const ux=basis?basis[4]:0,uy=basis?basis[5]:1,uz=basis?basis[6]:0;
        if(listener.positionX){
            listener.positionX.value=x;listener.positionY.value=y;listener.positionZ.value=z;
            listener.forwardX.value=fx;listener.forwardY.value=fy;listener.forwardZ.value=fz;
            listener.upX.value=ux;listener.upY.value=uy;listener.upZ.value=uz;
        }else{
            listener.setPosition(x,y,z);listener.setOrientation(fx,fy,fz,ux,uy,uz);
        }
    }
    unlock() {
        if(this.closed)return;
        try {
            if(!this.context){
                const ctx=new AudioContext();
                this.context=ctx;
                const compressor=ctx.createDynamicsCompressor();
                compressor.threshold.value=-12;
                compressor.knee.value=14;
                compressor.ratio.value=3;
                compressor.attack.value=.012;
                compressor.release.value=.15;
                this.mix=compressor;this.output=ctx.createGain();
                compressor.connect(this.output);this.output.connect(ctx.destination);
                this.syncVolume();
                const decode=async sample=>{
                    try {
                        const bytes=Uint8Array.from(atob(sample),c=>c.charCodeAt(0));
                        return await ctx.decodeAudioData(bytes.buffer);
                    }catch{return null;}
                };
                this.ready=Promise.all([Promise.all(ArenaMaleOhSamples.map(decode)),decode(ArenaFemaleOhSample)])
                    .then(([male,female])=>({male:male.filter(Boolean),female}));
            }
            if(this.context.state==="suspended")this.context.resume().catch(()=>{});
        }catch{/* Other arena interactions still work if Web Audio is unavailable. */}
    }
    async play(id,age,sample,voice) {
        const started=performance.now(),generation=this.generation;
        const buffers=await this.ready;
        if(!buffers || this.closed || generation!==this.generation || this.context.state!=="running" || !this.output.gain.value)return;
        // Both female voice IDs from existing servers use the original isolated ó.
        const female=sample===1 || sample===2;
        if(female?!buffers.female:!buffers.male.length)return;
        const speaker=id===this.seat?null:Arena_catalog().seat(id);
        const mouthY=speaker?speaker.y+1.35:0;
        const distance=speaker?Math.hypot(speaker.x-this.ear.x,mouthY-this.ear.y,speaker.z-this.ear.z):0;
        const onset=started-age+(voice?.delay??0)*1000;
        const arrival=onset+distance/343*1000;
        const now=performance.now();
        if(now-arrival>500)return;
        const sound={buffer:female?buffers.female:null,male:female?null:buffers.male,voice,speaker,mouthY,distance,arrival};
        if(distance<=18)return this.startVoice(sound);

        // Use reaction times so that one cheer can span multiple WS packets.
        // Each seat counts once within its section and overlapping vowel window.
        const section=speaker.block.section;
        let group=this.sections.get(section);
        if(!group)this.sections.set(section,group=new Map());
        for(const [seat,entry] of group){
            if(entry.onset<now-750)group.delete(seat);
        }
        if(group.has(id))return;
        group.set(id,{onset,sound});
        const overlapping=[];
        for(const entry of group.values()){
            if(Math.abs(entry.onset-onset)<=350)overlapping.push(entry);
        }
        for(const entry of overlapping){
            if(!entry.sound)continue;
            const required=Math.min(12,2+Math.floor((entry.sound.distance-18)/9));
            if(overlapping.length>=required){
                this.startVoice(entry.sound);
                entry.sound=null;
            }
        }
    }
    startVoice({buffer,male,voice,speaker,mouthY,distance,arrival}) {
        const remaining=(arrival-performance.now())/1000;
        // Reserve a few channels for neighbors even during a full-stand cheer.
        if(remaining<-.5 || this.sources.size>=(distance>18?32:64))return;
        const source=this.context.createBufferSource();
        const chorus=voice?.chorus;
        source.buffer=male?male[chorus?Math.floor(Math.random()*male.length):this.nextMale]:buffer;
        source.playbackRate.value=voice?.rate??1;
        const gain=voice?.gain!=null?this.context.createGain():null;
        let tail=source,filter,spatial;
        if(speaker){
            spatial=this.context.createPanner();
            spatial.panningModel="equalpower";spatial.distanceModel="inverse";
            spatial.refDistance=1.6;spatial.rolloffFactor=.65;
            spatial.setPosition(speaker.x,mouthY,speaker.z);
            filter=this.context.createBiquadFilter();filter.type="lowpass";
            filter.frequency.value=Math.max(1550,7900/(1+distance*.032));filter.Q.value=.707;
            source.connect(filter);filter.connect(spatial);tail=spatial;
        }
        if(gain){
            gain.gain.value=voice.gain;
            tail.connect(gain);tail=gain;
        }
        tail.connect(this.mix);
        this.sources.add(source);
        source.onended=()=>{
            source.onended=null;
            source.disconnect();filter?.disconnect();spatial?.disconnect();gain?.disconnect();this.sources.delete(source);
        };
        source.start(this.context.currentTime+Math.max(0,remaining));
        if(male && !chorus)this.nextMale=(this.nextMale+1)%male.length;
    }
    stop() {
        this.generation=(this.generation||0)+1;
        this.sections.clear();
        for(const source of this.sources){source.stop();source.onended();}
    }
    close() {
        this.closed=true;this.stop();this.bindVideo(null);
        this.context?.close().catch(()=>{});
    }
}
