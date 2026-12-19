import test from "node:test";
import assert from "node:assert/strict";
import { handleDiaryAssist } from "./diary-assist-service.ts";
import { ingredientsForNutrition } from "./diary-ingredient.ts";

const meal={at:"2025-03-26T14:00",kind:"meal",title:"Reis",id:"a",person:"PersonB",revision:2,data:{note:"private Notiz"}};
const requestBody={mode:"analysis",person:"PersonB",selection:{from:"2025-03-01",to:"2025-03-28",notes:false,symptom:"",categories:["meal"]},versions:[["a",2]]};
function run(body,overrides={},answer={findings:[]}) {
  const requests=[];
  const post=handleDiaryAssist(new Request("https://nuzzle.example/api/diary-assist",{method:"POST",body:JSON.stringify(body)}),{
    sameOrigin:()=>true, identify:async()=>"PersonB",
    snapshot:async()=>Response.json({entries:[meal,{...meal,id:"b",person:"PersonA",title:"Partnergeheimnis"}]}),
    key:"test",send:async(url,options)=>{
      requests.push({url,body:JSON.parse(options.body)});
      return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(answer)}]}}]});
    },...overrides,
  });
  return {post,requests};
}
test("Nährwertaktualisierung schickt Zutaten in ihren Ausgangsmengen und liest nur Nährwerte", async () => {
  const ingredients = ingredientsForNutrition([
    { name:" Reis ", status:"confirmed", amount:"100-120 g", detail:"gekocht" },
    { name:"Joghurt", status:"suspected", amount:"1,5", unit:"EL" },
    { name:"Speck", status:"rejected", amount:"20", unit:"g" },
  ]);
  const { post, requests } = run({
    mode:"nutrition", ingredients: ingredients.map(ingredient => ({ ...ingredient, note:"privat" })),
    portionMultiplier:0.5, note:"nicht übertragen",
  }, {snapshot:async()=>{ throw new Error("kein Lesezugriff nötig"); }}, {
    nutrition:{energyKcal:{min:140,max:160},proteinG:4,carbsG:null,stale:true},
    dishes:[{ title:"Nicht übernehmen" }],
  });
  assert.deepEqual(await (await post).json(), { nutrition:{energyKcal:150,proteinG:4} });
  assert.equal(requests.length, 1);
  assert.deepEqual(JSON.parse(requests[0].body.contents[0].parts[0].text), { ingredients: [
    { name:"Reis", amount:"110", unit:"g", detail:"gekocht", estimated:true },
    { name:"Joghurt", amount:"1,5", unit:"EL" },
  ] });
});

test("Nährwertaktualisierung erkennt fehlende Angaben und ungültige Schätzwerte", async () => {
  const body = { mode:"nutrition", ingredients:[{name:"Reis"}] };
  assert.equal((await run(body, {}, {nutrition:{}}).post).status, 422);
  assert.equal((await run(body, {}, {nutrition:{energyKcal:-1}}).post).status, 502);
  const empty = run({ ...body, ingredients:[] });
  assert.equal((await empty.post).status, 400);
  assert.equal(empty.requests.length, 0);
});
test("Zugriff, Zeitraum und Vorschauversion werden vor der externen Anfrage geprüft",async()=>{
  const cases=[
    [requestBody,{sameOrigin:()=>false},403],[requestBody,{identify:async()=>null},401],
    [{...requestBody,person:"PersonA"},{},403],[{...requestBody,versions:[["a",1]]},{},409],
    [{...requestBody,selection:{...requestBody.selection,to:"2999-01-01"}},{},400],
    [{...requestBody,selection:{...requestBody.selection,from:"2025-02-31"}},{},400],
    [requestBody,{key:undefined},503],[requestBody,{snapshot:async()=>new Response(null,{status:503})},503],
  ];
  for(const [input,deps,status] of cases){
    const {post,requests}=run(input,deps);
    assert.equal((await post).status,status);
    assert.equal(requests.length,0);
  }
});
test("KI erhält nur geprüfte eigene Felder aus dem Serverstand",async()=>{
  const {post,requests}=run({...requestBody,entries:[{title:"eingeschleust"}]});
  const response=await post;
  assert.equal(response.status,200);
  assert.equal(response.headers.get("cache-control"),"no-store");
  assert.deepEqual(await response.json(),{findings:[]});
  assert.deepEqual(JSON.parse(requests[0].body.contents[0].parts[0].text).entries,[{ref:"1",at:meal.at,title:meal.title,kind:meal.kind,fields:{}}]);
});
test("Unbestätigte bzw. fehlgeschlagene URL-Abfrage erzeugt keinen Mahlzeitenvorschlag",async()=>{
  const {post,requests} = run({mode:"capture",source:"Link",text:"https://rezepte.example/essen"});
  assert.equal((await post).status,422);
  assert.equal(new URL(requests[0].url).hostname,"generativelanguage.googleapis.com");
  assert.deepEqual(requests[0].body.tools,[{url_context:{}}]);
  const local = run({mode:"capture",source:"Link",text:"http://localhost/x"});
  assert.equal((await local.post).status,400);
  assert.equal(local.requests.length,0);
});

test("Sprachaufnahme liefert den Mahlzeitvorschlag mit einer einzigen Anfrage", async () => {
  const audio = "UklGRiQAAABXQVZF";
  const dishes = [{ title: "Reis mit Paprika", ingredients: [{ name: "Reis", status: "suspected" }] }];
  const { post, requests } = run({ mode: "capture", source: "Sprache", text: "", audio }, {}, { dishes });
  assert.deepEqual(await (await post).json(), { dishes });
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].body.contents[0].parts, [{ inlineData: { mimeType: "audio/wav", data: audio } }]);
  const malformed = run({ mode: "capture", source: "Sprache", text: "", audio: "ABCD" });
  assert.equal((await malformed.post).status, 400);
  assert.equal(malformed.requests.length, 0);
});

test("KI-Angaben werden nach Menge, Einheit und Beschreibung getrennt und Spannen gemittelt", async () => {
  const ingredients = [
    { name:"Zwiebel",status:"suspected",amount:"10-20g",unit:"g",detail:"fein gehackt" },
    { name:"Paprika",status:"suspected",amount:2,unit:"Stk",estimated:false },
    { name:"Käse",status:"unclear",amount:"10 Gramm bis 20 g" },
  ];
  const {post} = run({mode:"capture",source:"Beschreibung",structured:true,text:"Gemüsepfanne"}, {}, {
    dishes:[{title:"Gemüsepfanne",ingredients,nutrition:{energyKcal:{min:300,max:400},fatG:12}}],
  });
  assert.deepEqual(await (await post).json(),{dishes:[{title:"Gemüsepfanne",ingredients:[
    {name:"Zwiebel",status:"suspected",amount:"15",unit:"g",detail:"fein gehackt",estimated:true},
    {name:"Paprika",status:"suspected",amount:"2",unit:"Stk"},
    {name:"Käse",status:"unclear",amount:"15",unit:"g",estimated:true},
  ],nutrition:{energyKcal:350,fatG:12}}]});
});

test("mehrere Mahlzeitenfotos und ihre Hinweise gehen geordnet in einer Anfrage an Gemini", async () => {
  const dishes = [{title:"Mahlzeit",ingredients:[{name:"Reis",status:"suspected"}]}];
  const rice = { mimeType:"image/jpeg", data:"AAAA" };
  const side = { mimeType:"image/png", data:"BBBB" };
  const {post,requests} = run({mode:"capture",source:"Foto",structured:true,text:"",
    images:[{...rice,description:"Derselbe Teller von oben"},{...side,description:"Beilage"}]}, {}, {dishes});
  assert.deepEqual(await (await post).json(),{dishes});
  assert.equal(requests.length,1);
  assert.deepEqual(requests[0].body.contents[0].parts,[
    {text:'Foto 1. Beschreibung: "Derselbe Teller von oben"'}, {inlineData:rice},
    {text:'Foto 2. Beschreibung: "Beilage"'}, {inlineData:side},
  ]);
  assert.match(requests[0].body.systemInstruction.parts[0].text,/genau einem Mahlzeitvorschlag/);
  const legacy = run({mode:"capture",source:"Foto",text:"",image:rice}, {}, {dishes});
  assert.equal((await legacy.post).status,200);
  assert.deepEqual(legacy.requests[0].body.contents[0].parts,[{inlineData:rice}]);
});

test("gemeinsame Mahlzeitenbeschreibung und optionale Kategorien gelten auf der richtigen Ebene", async () => {
  const image = { mimeType:"image/jpeg", data:"AAAA" };
  const {post,requests} = run({mode:"capture",source:"Foto",structured:true,text:"Mahlzeit ohne Zwiebeln",
    images:[{...image,category:"portion"},{...image,category:"recipe"},{...image,category:"custom",description:"Nachtisch"},image]},
    {}, {dishes:[{title:"Mahlzeit",ingredients:[]}]});
  assert.equal((await post).status,200);
  assert.deepEqual(requests[0].body.contents[0].parts,[
    {text:'Gemeinsame Beschreibung zur Mahlzeit: "Mahlzeit ohne Zwiebeln"'},
    {text:"Foto 1. Kategorie: Portion"}, {inlineData:image},
    {text:"Foto 2. Kategorie: Rezept"}, {inlineData:image},
    {text:'Foto 3. Kategorie: Freitext. Beschreibung: "Nachtisch"'}, {inlineData:image},
    {text:"Foto 4"}, {inlineData:image},
  ]);
  assert.match(requests[0].body.systemInstruction.parts[0].text,/gilt für alle Fotos/);
});

test("ungültige Fotolisten und zu große Fotogesamtgröße stoppen vor Gemini", async () => {
  const image = { mimeType:"image/jpeg", data:"AAAA" };
  for (const [payload,status] of [
    [{images:Array(5).fill(image)},400],
    [{images:[]},400],
    [{images:[{...image,category:"unknown"}]},400],
    [{images:[{...image,description:"x".repeat(501)}]},400],
    [{images:[image],image},400],
    [{images:Array(4).fill({...image,data:"A".repeat(1_660_000)})},413],
  ]) {
    const request = run({mode:"capture",source:"Foto",text:"",...payload},{});
    assert.equal((await request.post).status,status);
    assert.deepEqual(request.requests,[]);
  }
});
