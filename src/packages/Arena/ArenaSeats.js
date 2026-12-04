class ArenaSeatPicker {
    constructor(panel,people,own,choose,seatLimit) {
        Object.assign(this,{panel,people,own,choose,seatLimit,catalog:Arena_catalog()});
        this.shapes=new Map(); this.cells=new Map();
        panel.innerHTML=`<div class="ex-arena-title"><div><h2>场馆座位图</h2><span class="ex-arena-zone-status"></span></div><button data-action="dismiss">关闭</button></div>
        <div class="ex-arena-map"><div class="ex-arena-seat-detail" hidden><button data-action="sections">‹ 全馆座位图</button><div class="ex-arena-rows"><div class="ex-arena-grid"></div></div></div></div>
        <div class="ex-arena-key"><i></i>空座 <i></i>已占 <i></i>我的位置 <span class="ex-arena-selection" role="status"></span>
        <span class="ex-arena-zoom"><button data-action="zoom-out" aria-label="缩小座位图">−</button><button data-action="zoom-reset" title="还原缩放">100%</button><button data-action="zoom-in" aria-label="放大座位图">＋</button></span>
        <button data-action="preview-mode" aria-pressed="false">预览视角</button><button data-action="recommend" class="ex-arena-primary">推荐空座</button></div>`;
        this.map=panel.querySelector(".ex-arena-map");
        this.detail=panel.querySelector(".ex-arena-seat-detail");
        this.rows=this.detail.querySelector(".ex-arena-rows");
        this.grid=this.rows.firstElementChild;
        this.mapZoom=1;this.rowZoom=1;
        this.caption=panel.querySelector(".ex-arena-zone-status");
        this.selection=panel.querySelector(".ex-arena-selection");
        const ns="http://www.w3.org/2000/svg";
        const svg=document.createElementNS(ns,"svg");
        svg.setAttribute("viewBox","-71 -62 142 124");svg.setAttribute("aria-label","东方体育中心看台分区图");
        const label=(text,x,z,cls)=>{
            const e=document.createElementNS(ns,"text");e.textContent=text;e.setAttribute("x",x);e.setAttribute("y",z);e.setAttribute("class",cls);svg.append(e);return e;
        };
        const center=document.createElementNS(ns,"rect");
        for(const [k,v] of Object.entries({x:-13,y:-8,width:26,height:16,rx:2,fill:"#252e39"}))center.setAttribute(k,v);
        svg.append(center);label("比赛舞台",0,.7,"stage");
        for(const b of this.catalog.blocks){
            const polygon=document.createElementNS(ns,"polygon");
            const steps=b.side%2?6:1, points=[];
            for(const out of [0,1])for(let i=0;i<=steps;i++){
                const t=out?1-i/steps:i/steps;
                const p=this.catalog.point(b,.012+t*.976,out);points.push(p.x.toFixed(2)+","+p.z.toFixed(2));
            }
            polygon.setAttribute("tabindex","0");polygon.setAttribute("role","button");
            polygon.setAttribute("points",points.join(" "));polygon.setAttribute("data-block",b.first);
            const title=document.createElementNS(ns,"title");polygon.append(title);svg.append(polygon);
            const p=this.catalog.point(b,.5,.5);
            label(b.section,p.x,p.z+.6,b.tier===3?"suite":"zone");
            this.shapes.set(b,{polygon,title});
        }
        this.map.append(svg); this.svg=svg;
        this.map.addEventListener("wheel",e=>{
            if(!e.deltaY)return;
            e.preventDefault();e.stopPropagation();
            const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?this.map.clientHeight:1);
            this.zoomBy(Math.exp(-Math.max(-320,Math.min(320,delta))*.0025),e.clientX,e.clientY);
        },{passive:false});
        panel.addEventListener("keydown",e=>{
            if(e.target.hasAttribute("data-block") && ["Enter"," "].includes(e.key)){
                e.preventDefault();e.target.dispatchEvent(new MouseEvent("click",{bubbles:true}));
            }
        });
        panel.addEventListener("click",e=>{
            const target=e.target.closest("[data-block],[data-id],[data-action]");
            if(!target)return;
            const d=target.dataset;
            if(d.action==="zoom-in")this.zoomBy(1.3);
            if(d.action==="zoom-out")this.zoomBy(1/1.3);
            if(d.action==="zoom-reset")this.zoomBy(1/(this.block?this.rowZoom:this.mapZoom));
            if(d.block!==undefined)this.selectBlock(this.catalog.blockAt(Number(d.block)));
            if(d.id!==undefined)this.pick(Number(d.id));
            if(d.action==="sections")this.selectBlock(null);
            if(d.action==="preview-mode"){
                this.preview=!this.preview;target.setAttribute("aria-pressed",String(this.preview));
                this.refresh();
            }
            if(d.action==="recommend"){
                const block=this.catalog.blocks.find(b=>b.section===101 && b.part==="外");
                const center=block.first+Math.floor(block.shape.rows/2)*block.columns+Math.floor(block.columns/2);
                const limit=this.seatLimit();
                for(let n=0;n<limit;n++){
                    const id=(center+n)%limit;
                    if(!this.people.has(id)){this.choose(id,false);return;}
                }
                this.selection.textContent="当前没有空座";
            }
        });
    }
    zoomBy(factor,x,y){
        const area=this.block?this.rows:this.svg,r=area.getBoundingClientRect();
        x??=r.left+r.width/2;y??=r.top+r.height/2;
        if(this.block){
            const before=this.grid.getBoundingClientRect(),old=this.rowZoom;
            this.rowZoom=Math.max(.7,Math.min(2.5,old*factor));
            this.grid.style.zoom=this.rowZoom;
            const after=this.grid.getBoundingClientRect();
            this.rows.scrollLeft+=after.left+(x-before.left)*this.rowZoom/old-x;
            this.rows.scrollTop+=after.top+(y-before.top)*this.rowZoom/old-y;
        }else{
            const matrix=this.svg.getScreenCTM();
            if(!matrix)return;
            const point=new DOMPoint(x,y).matrixTransform(matrix.inverse()),v=this.svg.viewBox.baseVal;
            const old=this.mapZoom,next=Math.max(1,Math.min(5,old*factor));
            const w=142/next,h=124/next;
            const left=Math.max(-71,Math.min(71-w,point.x-(point.x-v.x)*old/next));
            const top=Math.max(-62,Math.min(62-h,point.y-(point.y-v.y)*old/next));
            this.svg.setAttribute("viewBox",[left,top,w,h].join(" "));this.mapZoom=next;
        }
        this.showZoom();
    }
    showZoom(){
        this.panel.querySelector('[data-action="zoom-reset"]').textContent=Math.round(100*(this.block?this.rowZoom:this.mapZoom))+"%";
    }
    pick(id) {
        const person=this.people.get(id);
        if(person && !person.simulated && id!==this.own()){
            this.selection.textContent=Arena_seatLabel(id)+" · "+(person.name||"现场观众");return;
        }
        this.choose(id,this.preview);
    }
    selectBlock(b) {
        this.block=b;this.cells.clear();this.grid.replaceChildren();this.selection.textContent="";this.showZoom();
        this.detail.hidden=!b;this.svg.style.display=b?"none":"";
        if(b){
            const fragment=document.createDocumentFragment();
            for(let r=0;r<b.shape.rows;r++){
                const row=document.createElement("div");row.className="ex-arena-gridrow";
                const label=document.createElement("small");label.textContent=(r+1)+" 排";row.append(label);
                for(let c=0;c<b.columns;c++){
                    const id=b.first+r*b.columns+c,el=document.createElement("button");
                    el.type="button";el.dataset.id=id;el.textContent=c+1;row.append(el);this.cells.set(id,el);
                }
                fragment.append(row);
            }
            this.grid.append(fragment);this.rows.scrollLeft=0;this.rows.scrollTop=0;
            this.detail.querySelector("button").focus({preventScroll:true});
        }
        (b?this.detail:this.svg).animate([{opacity:.4,transform:"scale(.96)"},{opacity:1,transform:"scale(1)"}],{duration:240,easing:"ease-out"});
        this.refresh();
    }
    open(b=null) {this.panel.hidden=false;this.selectBlock(b);}
    refresh(){
        if(this.panel.hidden)return;
        const own=this.own();
        if(this.block){
            let count=0;
            for(const [id,el] of this.cells){
                const person=this.people.get(id),state=id===own?"own":person?"occupied":"free";
                if(person)count++;
                const label=Arena_seatLabel(id)+" · "+(id===own?"我的位置":person?(person.name||"现场观众")+(person.simulated?" · 可让座":""):"空座");
                if(el.title!==label){el.setAttribute("aria-label",label);el.title=label;}
                if(el.dataset.state!==state)el.dataset.state=state;
                el.disabled=id>=this.seatLimit()&&!this.preview;
            }
            this.caption.textContent=Arena_blockLabel(this.block)+(this.block.first>=this.seatLimit()?" · 仅可预览，离线可落座":"　"+count+" / "+this.block.count);
            return;
        }
        const counts=new Map();
        for(const id of this.people.keys()){
            const b=this.catalog.blockAt(id);counts.set(b,(counts.get(b)||0)+1);
        }
        for(const [b,{polygon,title}] of this.shapes){
            const ratio=(counts.get(b)||0)/b.count;
            const label=Arena_blockLabel(b)+" · "+Math.round(ratio*100)+"% 已占";
            title.textContent=label;polygon.setAttribute("aria-label",label);
            polygon.style.fill=this.catalog.blockAt(own)===b?"#f2ae72":b.tier===3?"#a77546":
                "hsl("+((b.tier===0?198:b.tier===1?210:225)-ratio*170)+" 28% "+(32+ratio*22)+"%)";
        }
        this.caption.textContent=this.people.values().next().value?.simulated?"点分区选座，模拟观众可以让座":"点看台或模拟包厢选座";
    }
}
