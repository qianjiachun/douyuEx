import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {test} from "node:test";
import {runInNewContext} from "node:vm";
import {fileURLToPath} from "node:url";

const source=await readFile(fileURLToPath(new URL("./ArenaTeams.js",import.meta.url)),"utf8");
const catalog=runInNewContext(source+"\nArena_teamCatalog",{URL});

test("team badges group child-player selections and preserve team order",()=>{
    const ids=[346,352,358,364,376,370,382,388,394,400,406,412,418,424,430,436,479,485,519,520,521,522];
    const cards=ids.map(id=>({
        id,
        name:id===412?"Vitality":"Team "+id,
        p_id:0,
        config:id===412?{
            pic1:"https://assets.example/primary.png",
            pic2:"https://assets.example/alternate.png",
            pic_switch:"https://assets.example/current.png"
        }:undefined,
        sub:id===412?[{id:415,name:"flameZ",p_id:412}]:[]
    }));
    const result=catalog({listnew:[{team_card:cards}]});
    assert.equal(result.teams.size,22);
    assert.equal(result.teams.get(412).name,"Vitality");
    assert.deepEqual([...result.teams.get(412).images],[
        "https://assets.example/alternate.png",
        "https://assets.example/primary.png"
    ]);
    assert.equal(result.parents.get(415),412);
    assert.deepEqual([...result.teams.keys()],ids);
});

test("team badges use display artwork instead of switch artwork",()=>{
    const result=catalog({listnew:[{team_card:[
        {id:"412",name:" Vitality ",p_id:0,config:{pic_switch:"https://assets.example/current.png",pic2:"http://assets.example/logo.png"}},
        {id:415,name:"flameZ",p_id:412}
    ]}]});
    assert.equal(result.teams.size,1);
    assert.equal(result.teams.get(412).name,"Vitality");
    assert.deepEqual([...result.teams.get(412).images],[]);
    assert.equal(result.parents.get(415),412);
});
