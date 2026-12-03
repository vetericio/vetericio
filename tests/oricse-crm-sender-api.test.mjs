import test from "node:test";
import assert from "node:assert/strict";
import { criarClienteSender } from "../src/lib/oricse-crm-sender-api.server.ts";

const token="a".repeat(32);
const resposta=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json"}});

test("Sender usa exclusivamente endpoints de campanhas de marketing e Bearer de servidor",async()=>{
  const pedidos=[];
  const cliente=criarClienteSender(token,async(url,init)=>{
    pedidos.push({url:String(url),method:init.method,headers:init.headers,body:init.body});
    if(String(url).endsWith("/groups"))return resposta({data:{id:"grupo1"}});
    if(String(url).endsWith("/campaigns"))return resposta({data:{id:"campanha1"}});
    return resposta({success:true,message:"Campaign started to send"});
  });
  assert.equal(await cliente.criarGrupo("Oricse teste"),"grupo1");
  assert.equal(await cliente.criarCampanha({grupo:"grupo1",assunto:"Assunto",conteudo:'<a href="{{unsubscribe_link}}">Sair</a>',remetente:"atendimento@oricse.com.br",titulo:"Oricse teste"}),"campanha1");
  await cliente.iniciarCampanha("campanha1");
  assert.deepEqual(pedidos.map(p=>new URL(p.url).pathname),[
    "/v2/groups","/v2/campaigns","/v2/campaigns/campanha1/send",
  ]);
  assert(pedidos.every(p=>p.headers.authorization===`Bearer ${token}`));
  assert.equal(JSON.parse(pedidos[1].body).reply_to,"atendimento@oricse.com.br");
  assert.equal(JSON.parse(pedidos[1].body).auto_followup_active,false);
});

test("reconcilia apenas recibos válidos e paginados; rejeita IDs duplicados",async()=>{
  const cliente=criarClienteSender(token,async url=>{
    const u=new URL(url);
    if(u.searchParams.get("page")==="1")return resposta({data:[{recipient_id:"r1",email:"a@example.com"}],meta:{last_page:2}});
    return resposta({data:[{recipient_id:"r2",email:"b@example.com"}],meta:{last_page:2}});
  });
  assert.deepEqual([...await cliente.enviados("c1")],[['a@example.com','r1'],['b@example.com','r2']]);
  const duplicado=criarClienteSender(token,async()=>resposta({data:[
    {recipient_id:"r1",email:"a@example.com"},{recipient_id:"r2",email:"A@example.com"},
  ],meta:{last_page:1}}));
  await assert.rejects(duplicado.enviados("c1"),/Recibo Sender inválido/);
});

test("falha fechada com paginação ilimitada e status não confirmado",async()=>{
  const cliente=criarClienteSender(token,async()=>resposta({data:[],meta:{last_page:31}}));
  await assert.rejects(cliente.enviados("c1"),/Paginação Sender não comprovada/);
  await assert.rejects(cliente.iniciarCampanha("../message/send"),/Identificador Sender inválido/);
});

test("consulta descadastros de campanha sem considerar endereço externo como comprovado",async()=>{
  const cliente=criarClienteSender(token,async()=>resposta({data:[{email:"A@example.com"},{email:"a@example.com"}],meta:{last_page:1}}));
  assert.deepEqual([...await cliente.descadastros("c1")],["a@example.com"]);
});

test("status verifica token por consulta limitada e somente leitura",async()=>{
  const pedidos=[];
  const cliente=criarClienteSender(token,async(url,init)=>{
    pedidos.push({url:String(url),method:init.method});return resposta({data:[]});
  });
  await cliente.verificarToken();
  assert.equal(pedidos.length,1);
  assert.equal(pedidos[0].method,"GET");
  assert.equal(new URL(pedidos[0].url).pathname,"/v2/campaigns");
  assert.equal(new URL(pedidos[0].url).searchParams.get("limit"),"1");
});
