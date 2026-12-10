const Arena_teamColors=[0x77d6d0,0xffa974,0x9fb7ff,0xf0cb69,0xcca6f0,0x9cd596];

function Arena_badgeId(value) {
    const id=typeof value==="string" && /^[1-9]\d*$/.test(value)?Number(value):value;
    return Number.isSafeInteger(id)&&id>0?id:null;
}

function Arena_teamCatalog(data) {
    const teams=new Map(),parents=new Map();
    const groups=Array.isArray(data?.listnew)?data.listnew:[];
    for(const group of groups){
        for(const card of Array.isArray(group?.team_card)?group.team_card:[]){
            const id=Arena_badgeId(card?.id),parent=Arena_badgeId(card?.p_id);
            if(!id)continue;
            if(parent){parents.set(id,parent);continue;}
            const name=typeof card.name==="string"?card.name.trim():"";
            if(!name)continue;
            if(!teams.has(id)){
                const images=[...new Set(["pic2","pic1"].map(key=>card.config?.[key]).filter(url=>{
                    try{return typeof url==="string" && new URL(url).protocol==="https:";}catch{return false;}
                }))];
                teams.set(id,{id,name,images,color:Arena_teamColors[id%Arena_teamColors.length],order:teams.size});
            }
            for(const child of Array.isArray(card.sub)?card.sub:[]){
                const childId=Arena_badgeId(child?.id);
                if(childId)parents.set(childId,id);
            }
        }
    }
    return {teams,parents};
}

async function Arena_teamRequest(path,params,signal,post=false) {
    const prefix=post?"/wgapi/livenc":"/wgapi/live";
    const url=new URL(prefix+"/match/matchcenter/teamfan/"+path,"https://www.douyu.com");
    const form=new URLSearchParams(post?{ctn:getCCN(),...params}:params);
    const request={credentials:"include",signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])};
    if(post){request.method="POST";request.body=form;}
    else url.search=form.toString();
    const response=await fetch(url,request);
    if(!response.ok)throw Error("team request failed");
    const result=await response.json();
    if(result?.error!==0)throw new ArenaTeamError(typeof result?.msg==="string"?result.msg:"");
    return result.data;
}

class ArenaTeamError extends Error {}

function Arena_teamImage(image,team,ready){
    let index=0;
    image.referrerPolicy="no-referrer";
    image.onload=()=>{image.onerror=null;ready?.();};
    function next(){
        const url=team.images[index++];
        if(url)image.src=url;
        else{image.onerror=null;image.hidden=true;image.removeAttribute("src");}
    }
    image.onerror=next;
    next();
}

function Arena_drawTeamLogo(ctx,image,x,y,width,height){
    const scale=Math.min(width/image.naturalWidth,height/image.naturalHeight);
    const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
    ctx.drawImage(image,x+(width-w)/2,y+(height-h)/2,w,h);
}

class ArenaTeams {
    constructor(dialog,active,changed) {
        this.dialog=dialog;
        this.active=active;
        this.changed=changed;
        this.teams=new Map();
        this.textures=new Map();
        this.logos=new Map();
        this.options=dialog.querySelector(".ex-arena-team-options");
        this.status=dialog.querySelector("[role=status]");
        this.confirm=dialog.querySelector('[data-action="team-confirm"]');
        this.retry=dialog.querySelector('[data-action="team-retry"]');
    }
    async load(room,user){
        this.request?.abort();
        this.clearAssets();
        this.request=new AbortController();
        this.room=room;this.user=user;
        this.badge=null;this.selected=null;this.busy=false;this.needsStatus=false;
        this.teams=new Map();this.parents=new Map();this.options.replaceChildren();
        this.changed();
        if(!room)return;
        const signal=this.request.signal;
        try{
            const data=await Arena_teamRequest("getConfigByRid",{rid:room},signal);
            if(!this.current(signal))return;
            Object.assign(this,Arena_teamCatalog(data));
            if(!this.teams.size)return;
            this.buildOptions();
            if(user==="guest")this.render("登录斗鱼后可选择主队");
            else this.readStatus();
            this.changed();
        }catch{
            // The feature becomes available once we have a usable room configuration.
        }
    }
    current(signal){return !signal.aborted && this.active(this.room,this.user);}
    get team(){return this.teams.get(this.badge);}
    resolve(data){
        const id=Arena_badgeId(data?.badge_id),parent=Arena_badgeId(data?.parent?.badge_id??data?.parent?.id);
        if(this.teams.has(id))return id;
        if(this.teams.has(parent))return parent;
        const mapped=this.parents.get(id);
        return this.teams.has(mapped)?mapped:null;
    }
    async readStatus(){
        if(this.busy||this.user==="guest"||!this.teams.size)return;
        const signal=this.request.signal;
        this.busy=true;this.needsStatus=true;
        this.render("正在读取斗鱼主队…");
        try{
            const data=await Arena_teamRequest("choseTeamStatus",{rid:this.room},signal,true);
            if(!this.current(signal))return;
            this.needsStatus=false;
            this.setBadge(this.resolve(data));
            this.render(this.team?"":"尚未选择主队");
        }catch{
            if(this.current(signal))this.render("读取主队失败，请重试");
        }finally{
            if(this.current(signal)){this.busy=false;this.render();this.changed();}
        }
    }
    setBadge(id){
        this.badge=id;
        this.selected=id;
    }
    async save(){
        if(this.confirm.disabled)return;
        const signal=this.request.signal,id=this.selected;
        if(!this.current(signal)||!this.teams.has(id))return;
        this.busy=true;this.render("正在同步到斗鱼…");
        try{
            await Arena_teamRequest("choseTeam",{badge_id:id},signal,true);
            if(!this.current(signal))return;
            this.setBadge(id);
            this.render("已同步到斗鱼");
        }catch(error){
            if(!this.current(signal))return;
            if(error instanceof ArenaTeamError)this.render(error.message?"保存失败 · "+error.message:"保存失败，请重试");
            else{
                this.busy=false;
                await this.readStatus();
                if(this.current(signal)&&!this.needsStatus){
                    this.selected=id;
                    this.render(this.badge===id?"已同步到斗鱼":"未确认换队结果 · 请重新确认");
                }
            }
        }finally{
            if(this.current(signal)){this.busy=false;this.render();this.changed();}
        }
    }
    buildOptions(){
        for(const team of this.teams.values()){
            const button=document.createElement("button"),image=document.createElement("img"),name=document.createElement("span");
            button.type="button";button.dataset.team=team.id;
            image.alt="";image.loading="lazy";Arena_teamImage(image,team);
            name.textContent=team.name;
            button.append(image,name);this.options.append(button);
        }
    }
    select(id){
        if(!this.teams.has(id)||this.busy||this.needsStatus||this.user==="guest")return;
        this.selected=id;this.render("");
    }
    render(message){
        if(message!==undefined)this.status.textContent=message;
        this.dialog.setAttribute("aria-busy",String(this.busy));
        const disabled=this.busy||this.needsStatus||this.user==="guest";
        for(const button of this.options.children){
            button.disabled=disabled;
            button.setAttribute("aria-pressed",String(Number(button.dataset.team)===this.selected));
        }
        this.confirm.disabled=disabled||!this.selected||this.selected===this.badge;
        this.retry.hidden=!this.needsStatus||this.busy;
    }
    distribution(people,ownSeat,local){
        const counts=new Map();
        if(ownSeat!==null && this.team)counts.set(this.badge,1);
        if(!local){
            for(const [seat,{teamBadgeId}] of people){
                if(seat!==ownSeat && this.teams.has(teamBadgeId))counts.set(teamBadgeId,(counts.get(teamBadgeId)??0)+1);
            }
        }
        return Array.from(counts,([id,count])=>({team:this.teams.get(id),count}))
            .sort((a,b)=>b.count-a.count||a.team.order-b.team.order);
    }
    logo(team){
        if(!this.logos.has(team)){
            const image=new Image();
            image.crossOrigin="anonymous";
            this.logos.set(team,image);
            Arena_teamImage(image,team,()=>{
                this.textures.get(team)?.paint(image);
                this.assetChanged?.(team);
            });
        }
        const image=this.logos.get(team);
        return image.complete&&image.naturalWidth?image:null;
    }
    texture(team){
        if(this.textures.has(team))return this.textures.get(team).texture;
        const canvas=document.createElement("canvas");canvas.width=512;canvas.height=256;
        const ctx=canvas.getContext("2d"),texture=new THREE.Texture(canvas);
        texture.arenaShared=true;
        const paint=logo=>{
            ctx.fillStyle="#172334";ctx.fillRect(0,0,512,256);
            ctx.fillStyle="#"+team.color.toString(16).padStart(6,"0");
            ctx.fillRect(0,0,512,13);ctx.fillRect(0,243,512,13);
            if(logo)Arena_drawTeamLogo(ctx,logo,126,19,260,133);
            ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle="#ffffff";
            ctx.font=(logo?"bold 54px":"bold 83px")+" Arial, Microsoft YaHei, sans-serif";
            ctx.fillText(team.name,256,logo?196:128,458);
            texture.needsUpdate=true;
        };
        paint(this.logo(team));
        this.textures.set(team,{texture,paint});
        return texture;
    }
    close(){
        this.request?.abort();
        this.clearAssets();
    }
    clearAssets(){
        for(const image of this.logos.values()){
            image.onload=image.onerror=null;
            image.removeAttribute("src");
        }
        for(const {texture} of this.textures.values())texture.dispose();
        this.logos.clear();
        this.textures.clear();
    }
}
