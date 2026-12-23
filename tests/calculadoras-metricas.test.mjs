import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reduzirIpCalc, validarEventoCalc } from "../src/public-calculadoras/metricas.ts";
import { responderVitrine } from "../src/public-calculadoras/render.ts";

test("IP não é preservado inteiro, tanto IPv4 quanto IPv6",()=>{
 assert.equal(reduzirIpCalc("203.0.113.77"),"203.0.113.0/24");
 assert.equal(reduzirIpCalc("::ffff:192.0.2.77"),"192.0.2.0/24");
 assert.equal(reduzirIpCalc("2001:db8:abc:dd::7"),"2001:db8:abc::/48");
 assert.equal(reduzirIpCalc("2001:db8::a"),"2001:db8:0::/48");
 for(const ip of ["","999.2.3.4","2001:db8:abc","2001::db8::a",":::","host.example","10.0.0.4:80",null])assert.equal(reduzirIpCalc(ip),null,ip);
});
test("apenas eventos enumerados da página pública, sem valores ou dados pessoais",()=>{
 const ok={acao:"abrir",pagina:"fluidos",abertura:null,segundos:0};
 assert.deepEqual(validarEventoCalc({acao:"abrir",pagina:"fluidos"}),ok);
 for(const x of [
  {acao:"calcular",pagina:"fluidos"},
  {...ok,peso:3},{...ok,valor:45},{...ok,email:"a@exemplo.invalid"},{...ok,ip:"198.51.100.8"},
  {...ok,pagina:"/internacao"},{...ok,acao:"pressionou_tecla"},{...ok,segundos:31},{...ok,segundos:-10},
 ] )assert.equal(validarEventoCalc(x),null);
});
test("aviso de escolha e página continuam fora do aplicativo clínico; calculadoras ficam imediatamente antes do Bulário no Admin",async()=>{
 const r=responderVitrine(new Request("https://oricse.com.br/calculadora"));
 const html=await r.text();
 assert.match(html,/Permitir medição/);
 assert.match(html,/Não permitir/);
 assert.match(html,/Não coletamos o que você digita/);
 assert.doesNotMatch(html,/supabase|\/internacao|name="peso"/);
 const admin=readFileSync("src/components/admin/AdminShell.tsx","utf8");
 assert.match(admin,/id: "acessos-calculadoras"[^\n]+,\n\s*\{ id: "bulario"[^\n]+,\n\];/);
 const worker=readFileSync("scripts/patch-wrangler.mjs","utf8");
 assert.match(worker,/if \(pathname === rotaLerCalc\) return lerAcessosCalc/);
});

test("o relatório não atende visitantes, acessos cross-site ou método GET",async ()=>{
 const {lerAcessosCalc,coletarAcessosCalc}=await import("../src/public-calculadoras/metricas.server.ts");
 const admin="https://oricse.com.br/api/admin/calculadora/acessos";
 const pub="https://oricse.com.br/api/public/calculadora/acessos";
 assert.equal((await lerAcessosCalc(new Request(admin))).status,405);
 assert.equal((await lerAcessosCalc(new Request(admin,{method:"POST",headers:{origin:"https://outro.example"}}))).status,403);
 assert.equal((await lerAcessosCalc(new Request(admin,{method:"POST",headers:{origin:"https://oricse.com.br"}}))).status,401);
 assert.equal((await coletarAcessosCalc(new Request(pub,{method:"POST",headers:{origin:"https://clinica.oricse.com.br"}}))).status,403);
});
