import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const file=name=>fs.readFileSync(new URL("../"+name,import.meta.url),"utf8");
test("cada card de solução tem âncora existente e preserva Portal do Tutor",()=>{
 const home=file("src/routes/index.tsx"),solucoes=file("src/routes/solucoes.tsx");
 const block=home.match(/const modulos = \[([\s\S]*?)\] as const;/)?.[1];
 assert.ok(block);
 const anchors=[...block.matchAll(/ancora: "([^"]+)"/g)].map(m=>m[1]);
 assert.equal(anchors.length,12);
 const valid=new Set([...solucoes.matchAll(/\{ id:"([^"]+)"/g)].map(m=>m[1]));
 assert.ok(anchors.every(a=>valid.has(a)));
 assert.match(home,/href=\{`\/solucoes#\$\{ancora\}`\}/);
 assert.match(home,/Portal do Tutor/);
});
test("menu desktop e mobile usam o mesmo breakpoint, fechamento e controle acessível",()=>{
 const home=file("src/routes/index.tsx");
 const desktop=home.match(/<nav[^>]+data-visual-id="home-menu-superior"[^>]+>/)?.[0];
 const mobile=home.match(/<nav id="home-menu-mobile"[\s\S]*?<\/nav>/)?.[0];
 assert.ok(desktop&&mobile);
 assert.match(desktop,/hidden .*lg:flex/);
 assert.doesNotMatch(desktop,/md:flex/);
 assert.match(mobile,/lg:hidden/);
 assert.match(home,/aria-controls="home-menu-mobile"/);
 assert.equal((mobile.match(/onClick=\{\(\)=>setMenu\(false\)\}/g)||[]).length,6);
 assert.match(home,/e.key === "Escape"/);
 assert.match(home,/if \(!desktop.matches \|\| !menu\) return;/);
 assert.match(home,/menuDesktop.current\?\.querySelector<HTMLAnchorElement>\("a"\)/);
});
test("rodapé institucional tem links legais apenas no ramo da plataforma",()=>{
 const footer=file("src/components/RodapeInstitucional.tsx");
 assert.match(footer,/!linkMarca && !marcaDaClinica && \(\s*<nav[\s\S]*?href="\/termos-de-uso"[\s\S]*?href="\/politica-de-privacidade"/);
 assert.match(file("src/routes/modelos.tsx"),/\$\{clinicSiteTemplates.length\} modelos/);
});
