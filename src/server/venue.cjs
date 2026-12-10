// Shared by the standalone service and the userscript build. Walk each tier
// counterclockwise from the north-east end of the north stand.
module.exports = function Arena_createVenue() {
    const tiers = [
        { rows: 8, base: 3.2, rise: .51, depth: 7.1, x: 36, z: 26, radius: 10, sides: [
            [120,101,102], [103,104], [105,106], [107,108], [109,110,111,112,113],
            [114,115], [116,117], [118,119]
        ] },
        { rows: 8, base: 9.5, rise: .58, depth: 7.6, x: 47, z: 37, radius: 18, sides: [
            [235,236,237,238,201,202,203,204,205], [206,207,208], [209,210,211,212],
            [213,214,215], [216,217,218,219,220,221,222,223,224], [225,226,227],
            [228,229,230,231], [232,233,234]
        ] },
        { rows: 11, base: 20.0, rise: .46, depth: 10.6, x: 57, z: 47, radius: 22, sides: [
            [323,324,301,302], [303,304,305], [306,307,308], [309,310], [311,312,313,314,315],
            [316], [317,318,319,320], [321,322]
        ] }
    ];
    const blocks = [];
    const inside = new Set([101,102,105,106,109,110,111,112,113,116,117,120]);
    let capacity = 0;
    function add(section, side, start, end, tier, part, shape, fixedColumns) {
        const length = side % 2 ? (shape.radius + shape.depth / 2) * Math.PI / 2 :
            2 * ((side % 4 === 0 ? shape.x : shape.z) - shape.radius);
        const columns = fixedColumns || Math.max(4, Math.floor((length * (end - start) - 1.15) / .78));
        const count = columns * shape.rows;
        blocks.push({ section, side, start, end, tier, part, shape, columns, count, first: capacity });
        capacity += count;
    }
    for (const [level, shape] of tiers.entries()) {
        shape.sides.forEach((sections, side) => sections.forEach((section, i) => {
            // Section 101 spans the broad central bay in the supplied floor plan.
            const steps = level === 0 && side === 0 ? [0,.21,.79,1] : null;
            const start = steps ? steps[i] : i / sections.length;
            const end = steps ? steps[i+1] : (i+1) / sections.length;
            add(section, side, start, end, level, inside.has(section) ? "外" : "", shape);
            if (inside.has(section)) add(section, side, start, end, level, "内",
                { ...shape, rows: 5, depth: 4.3, x: 31, z: 21, radius: 5, base: .65, rise: .43 });
        }));
    }
    // S01–S12 retain their original seat IDs. The remaining short-end and
    // corner rooms complete the second-level hospitality ring.
    const suite={rows:2, base:14.55, rise:.30, depth:1.82, x:55.2, z:45.2, radius:26.2};
    for(const side of [0,4]) for(let i=0;i<6;i++)
        add("S"+String((side===0?0:6)+i+1).padStart(2,"0"),side,(i+.025)/6,(i+.975)/6,3,"",suite,6);
    const legacyCapacity=capacity;
    let suiteNumber=13;
    for(const side of [1,2,3,5,6,7]){
        const rooms=side%2?4:5;
        for(let i=0;i<rooms;i++)add("S"+suiteNumber++,side,(i+.025)/rooms,(i+.975)/rooms,3,"",suite,6);
    }
    function blockAt(id) {
        if (!Number.isInteger(id) || id < 0 || id >= capacity) return null;
        let lo = 0, hi = blocks.length - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (blocks[mid].first <= id) lo = mid; else hi = mid - 1;
        }
        return blocks[lo];
    }
    function point(block, across, out) {
        const s = block.shape, side = block.side;
        const t = block.start + (block.end - block.start) * across;
        const cx = s.x - s.radius, cz = s.z - s.radius;
        const r = s.radius + s.depth * out;
        let x, z;
        if (side % 2) {
            const a = (-1 - (side-1)/2 - t) * Math.PI/2;
            x = (side < 4 ? -cx : cx) + r*Math.cos(a);
            z = (side === 1 || side === 7 ? -cz : cz) + r*Math.sin(a);
        } else if (side === 0 || side === 4) {
            x = (side === 0 ? 1 : -1) * cx * (1-2*t);
            z = (side === 0 ? -1 : 1) * (cz+r);
        } else {
            x = (side === 2 ? -1 : 1) * (cx+r);
            z = (side === 2 ? -1 : 1) * cz * (1-2*t);
        }
        return {x,z,y:s.base + out*s.rows*s.rise};
    }
    function seat(id) {
        const b = blockAt(id), local = id - b.first;
        const row = Math.floor(local / b.columns), col = local % b.columns;
        const p = point(b, .035 + .93*(col+.5)/b.columns, (row+.5)/b.shape.rows);
        return {...p, row, col, block:b, angle: Math.atan2(p.x,p.z)};
    }
    const palette={
        skin:[0xe2ab82,0xf4c9a6,0xc58c64,0xa77150,0x80533f,0x593b31,0xffdfc7,0xe7bb93,0x966044,0x463029],
        dye:[0x352a29,0x765037,0xdba45d,0xb1a8aa,0x4b627c,0x151821,0xa64c39,0xf0dcb5,0x809c9a,0x9c749e,0xcd8294,0xe2e7ed],
        jersey:[0xe85638,0x358394,0xe5bd65,0x556fb5,0xeee7dc,0x3a404d,0xa93042,0xef854c,0xffca85,0xf4db6c,0x869d57,0x31593e,0x409970,0x70c2a1,0x60c9d7,0x336a94,0x263b69,0x8da6df,0x8b67a9,0xcba7db,0xd27094,0xf0b7b0,0x978579,0x20252c],
        scarf:[0xee7751,0x5cbcb7,0xf1cb67,0x7292db,0xf1e8d8,0x3a404d,0xb73942,0xe69a51,0xe8be87,0xece378,0xa8bc6e,0x385d43,0x4a9e6d,0x80cec3,0x52bbdc,0x4477a3,0x324477,0xabc8e7,0x8969a9,0xc9a9db,0xd47fa9,0xf2c1bc,0xa08c82,0x242b34]
    };
    const limits = { skin:palette.skin.length, hair:4, dye:palette.dye.length, jersey:palette.jersey.length, hat:3, scarf:palette.scarf.length };
    function profile(value) {
        const clean = {};
        for (const key of Object.keys(limits)) {
            const n = value && value[key];
            clean[key] = Number.isInteger(n) && n >= 0 && n < limits[key] ? n : 0;
        }
        const number = value?.shirtNumber;
        // Older peers send only appearance fields. Give the same jersey a stable
        // number in every viewer's copy, including after a new snapshot.
        clean.shirtNumber = Number.isInteger(number) && number >= 1 && number <= 99 ? number :
            1 + Object.values(clean).reduce((hash, field) => (hash * 31 + field) >>> 0, 0) % 99;
        clean.glasses = [1,2].includes(value?.glasses) ? value.glasses : 0;
        clean.gender = value?.gender === 1 ? 1 : 0;
        clean.name = Array.from(String(value?.name || "").replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,"").trim()).slice(0,12).join("");
        return clean;
    }
    function seatProfile(value) {
        const clean=profile(value);
        if(Number.isSafeInteger(value?.teamBadgeId) && value.teamBadgeId>0)clean.teamBadgeId=value.teamBadgeId;
        return clean;
    }
    // Reaction-only packets share the same sequence stream as JSON seat patches.
    // Header: sequence, online count, server time. Each action uses five bytes.
    const kinds=["clap","scarf","wave","wave","oh","egg","house","tomato","lightwave","lightjoin","rose","poop","trophy","machineoh"];
    function ohVoice(look) {
        return look?.gender===1 ? 1+(look.shirtNumber%2) : 0;
    }
    function encodeReactions(seq,count,events,now){
        const buffer=new ArrayBuffer(14+5*events.length),view=new DataView(buffer);
        view.setUint32(0,seq);view.setUint16(4,count);view.setFloat64(6,now);
        events.forEach(([id,kind,time,direction],i)=>{
            const offset=14+i*5;
            view.setUint16(offset,id);
            view.setUint8(offset+2,kind==="wave"&&direction===-1?3:kinds.indexOf(kind));
            view.setUint16(offset+3,Math.min(65535,Math.max(0,now-time)));
        });
        return buffer;
    }
    function decodeReactions(view){
        if(view.byteLength<14 || (view.byteLength-14)%5)throw Error("invalid arena patch");
        const now=view.getFloat64(6),events=[];
        for(let i=14;i<view.byteLength;i+=5){
            const kind=view.getUint8(i+2);
            const event=[view.getUint16(i),kinds[kind],now-view.getUint16(i+3)];
            if(event[1]==="wave")event.push(kind===3?-1:1);
            events.push(event);
        }
        return {type:"patch",seq:view.getUint32(0),count:view.getUint16(4),now,seats:[],events};
    }
    return { blocks, capacity, legacyCapacity, blockAt, point, seat, profile, seatProfile, palette, ohVoice, reactionIntervalMs:1000, reactions:[...new Set(kinds),"flag"], encodeReactions, decodeReactions };
};
