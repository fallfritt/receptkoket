const $ = id => document.getElementById(id);
const STORE_KEY = "receptkoket.v1.recipes";
let current = {id:null,title:"Mitt recept",url:"",basePortions:4,portions:4,ingredients:[],instructions:[],meta:""};
let wakeLock = null, deferredInstall = null;

function safeText(value){return String(value ?? "").replace(/\s+/g," ").trim()}
function readLibrary(){try{return JSON.parse(localStorage.getItem(STORE_KEY)||"[]")}catch{return []}}
function writeLibrary(items){localStorage.setItem(STORE_KEY,JSON.stringify(items));updateSavedCount()}
function updateSavedCount(){const el=$("savedCount");if(el)el.textContent=`(${readLibrary().length})`}
function formatNumber(n){if(Math.abs(n-Math.round(n))<.001)return String(Math.round(n));return String(Math.round(n*100)/100).replace(".",",")}
function scaleIngredient(text,base,target){
  const ratio=Number(target)/Number(base);if(!Number.isFinite(ratio)||ratio===1)return text;
  return text.replace(/^(\s*)(\d+(?:[.,]\d+)?)(?=\s|$)/,(m,space,num)=>space+formatNumber(Number(num.replace(",","."))*ratio));
}
function render(){
  $("recipeTitle").value=current.title;$("recipeUrl").value=current.url||"";
  $("portions").value=current.portions;$("recipeMeta").textContent=current.meta||`Grundrecept: ${current.basePortions} portioner`;
  $("ingredientCount").textContent=current.ingredients.length;
  const ul=$("ingredients");ul.innerHTML="";
  if(!current.ingredients.length)ul.innerHTML='<li class="empty">Dina ingredienser visas här.</li>';
  current.ingredients.forEach((it,i)=>{
    const li=document.createElement("li"),label=document.createElement("label"),cb=document.createElement("input"),span=document.createElement("span");
    label.className="ingredient"+(it.checked?" checked":"");cb.type="checkbox";cb.checked=!!it.checked;
    cb.addEventListener("change",()=>{current.ingredients[i].checked=cb.checked;render()});
    span.textContent=scaleIngredient(it.text,current.basePortions,current.portions);label.append(cb,span);li.append(label);ul.append(li);
  });
  const ol=$("instructions");ol.innerHTML="";
  if(!current.instructions.length)ol.innerHTML='<li class="empty">Instruktionerna visas här.</li>';
  current.instructions.forEach(t=>{const li=document.createElement("li");li.textContent=t;ol.append(li)});
}
function findStructuredRecipe(data){
  const stack=[data];
  while(stack.length){
    const x=stack.pop();if(!x)continue;
    if(Array.isArray(x)){stack.push(...x);continue}
    if(typeof x!=="object")continue;
    const types=[].concat(x["@type"]||[]).map(v=>String(v).toLowerCase());
    if(types.includes("recipe")&&x.recipeIngredient&&x.recipeInstructions)return x;
    Object.values(x).forEach(v=>{if(v&&typeof v==="object")stack.push(v)});
  }
  return null;
}
function makeRecipe(recipe,url){
  const ingredients=(recipe.recipeIngredient||[]).map(x=>({text:safeText(x),checked:false})).filter(x=>x.text);
  const instructions=[];
  function collect(v){
    if(typeof v==="string"){const s=cleanLine(v);if(s)instructions.push(s)}
    else if(Array.isArray(v))v.forEach(collect);
    else if(v&&typeof v==="object"){if(v.text)collect(v.text);if(v.itemListElement)collect(v.itemListElement)}
  }
  collect(recipe.recipeInstructions||[]);
  if(!ingredients.length||!instructions.length)throw Error("Receptdata saknar ingredienser eller instruktioner.");
  const yieldText=String(Array.isArray(recipe.recipeYield)?recipe.recipeYield[0]:(recipe.recipeYield||"4"));
  const m=yieldText.match(/\d+(?:[.,]\d+)?/),portions=m?Number(m[0].replace(",",".")):4;
  return {id:null,title:safeText(recipe.name)||"Importerat recept",url,basePortions:portions||4,portions:portions||4,ingredients,instructions,meta:"Smartimport · kontrollera innehållet"};
}
function cleanLine(value){
  let s=String(value||"").trim();
  s=s.replace(/^>\s*/,"").replace(/^\s*[-*+•]\s*/,"").replace(/^\s*\d+[.)]\s*/,"").replace(/^\s*\[[ xX]\]\s*/,"");
  s=s.replace(/!\[[^\]]*\]\([^)]*\)\s*/g,"").replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g,"$1");
  s=s.replace(/\*\*/g,"").replace(/__/g,"").replace(/\s+/g," ").trim();
  if(!s||/^https?:\/\//i.test(s)||/^!\[/.test(s))return "";
  return s;
}
function headingKey(value){
  return String(value||"").replace(/^#{1,6}\s*/,"").replace(/\*\*/g,"").replace(/__/g,"").replace(/:$/,"").replace(/\s+/g,"").toLocaleLowerCase("sv-SE");
}
function parseSmartRecipeText(body,url){
  const scripts=body.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi)||[];
  for(const block of scripts){
    try{
      const json=block.replace(/^<script[^>]*>/i,"").replace(/<\/script>$/i,"");
      const recipe=findStructuredRecipe(JSON.parse(json));if(recipe)return makeRecipe(recipe,url);
    }catch{}
  }
  try{const data=JSON.parse(body);body=data.content||data.text||body}catch{}
  const lines=String(body).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const ingredientHeads=new Set(["ingredients","ingredient","ingredienser","dubehöver","detbehöverdu","whatyouneed","youwillneed"]);
  const instructionHeads=new Set(["instructions","instruction","directions","method","preparation","görsåhär","såhärgördu","tillagning","instruktioner","beskrivning"]);
  const stopHeads=new Set(["nutrition","näringsvärde","comments","kommentarer","relatedrecipes","liknanderecept","utrustning","equipment","tips","anteckningar"]);
  let title="",section="",sawTitle=false,explicitIngredients=false;
  const ingredients=[],instructions=[];
  for(const raw of lines){
    const key=headingKey(raw),isHeading=/^#{1,6}\s/.test(raw);
    const cleaned=raw.replace(/^#{1,6}\s*/,"").replace(/\*\*/g,"").replace(/__/g,"").trim();
    if(!title&&(isHeading||/^title\s*:/i.test(raw))){
      title=safeText(cleaned.replace(/^title\s*:/i,""));sawTitle=true;continue;
    }
    if(ingredientHeads.has(key)){section="ingredients";explicitIngredients=true;continue}
    if(instructionHeads.has(key)){section="instructions";continue}
    if(stopHeads.has(key)){section="";continue}
    if(isHeading){section="";continue}
    const line=cleanLine(cleaned);
    if(!line||/^(markdown content|url:|title:)/i.test(line)||/^(annons|reklam|sponsrat|dela recept|skriv ut|hoppa till)/i.test(line))continue;
    // Some recipe pages have no explicit ingredients heading: ingredient lines follow the title.
    if(!section&&!explicitIngredients&&sawTitle)section="ingredients";
    if(section==="ingredients"&&line.length<250)ingredients.push({text:line,checked:false});
    if(section==="instructions"&&line.length<1200)instructions.push(line);
  }
  if(!ingredients.length||!instructions.length)throw Error(`Hittade ${ingredients.length} ingredienser och ${instructions.length} instruktioner.`);
  const pm=title.match(/(?:,|\s)(\d+(?:[.,]\d+)?)\s*(?:p\b|portioner|personer|servings?)\b/i);
  const portions=pm?Number(pm[1].replace(",",".")):4;
  return {id:null,title:title||"Importerat recept",url,basePortions:portions||4,portions:portions||4,ingredients:ingredients.slice(0,100),instructions:instructions.slice(0,100),meta:"Smartimport · kontrollera innehållet"};
}
function validateUrl(value){
  try{const u=new URL(value);if(!["http:","https:"].includes(u.protocol))throw Error();return u.href}catch{return null}
}
async function smartImport(){
  const url=validateUrl(safeText($("recipeUrl").value));
  if(!url){$("fetchStatus").textContent="Klistra först in en giltig webbadress.";return}
  const button=$("smartImportBtn");button.disabled=true;
  $("fetchStatus").textContent="Smartimport läser sidan via Jina Reader. Webbadressen skickas till en extern tjänst…";
  try{
    const response=await fetch("https://r.jina.ai/"+url,{headers:{"Accept":"text/plain"},cache:"no-store"});
    if(!response.ok)throw Error("Läsartjänsten svarade med HTTP "+response.status+".");
    const body=await response.text();if(!body||body.trim().length<80)throw Error("Läsartjänsten returnerade inget användbart sidinnehåll.");
    current=parseSmartRecipeText(body,url);render();
    $("fetchStatus").textContent=`Smartimport klar: ${current.ingredients.length} ingredienser och ${current.instructions.length} steg. Kontrollera resultatet innan du sparar.`;
  }catch(error){$("fetchStatus").textContent="Smartimport misslyckades: "+(error?.message||"Sidan kunde inte läsas.")+" Prova manuell inklistring."}
  finally{button.disabled=false}
}
async function fetchRecipe(){
  const url=validateUrl(safeText($("recipeUrl").value));if(!url){$("fetchStatus").textContent="Kontrollera webbadressen.";return}
  $("fetchStatus").textContent="Försöker läsa receptet direkt från webbplatsen…";
  try{
    const response=await fetch(url,{mode:"cors",credentials:"omit"});if(!response.ok)throw Error();
    const doc=new DOMParser().parseFromString(await response.text(),"text/html");
    let recipe=null;
    for(const s of doc.querySelectorAll('script[type="application/ld+json"]')){try{recipe=findStructuredRecipe(JSON.parse(s.textContent));if(recipe)break}catch{}}
    if(!recipe)throw Error();current=makeRecipe(recipe,url);render();
    $("fetchStatus").textContent=`Receptet lästes in. ${current.ingredients.length} ingredienser och ${current.instructions.length} steg hittades.`;
  }catch{$("fetchStatus").textContent="Webbplatsen tillåter inte direkt hämtning eller saknar läsbar receptdata. Prova Smartimport eller klistra in recepttexten manuellt."}
}
function parsePastedText(){
  const raw=$("rawRecipe").value.trim();if(!raw){$("fetchStatus").textContent="Klistra in recepttext först.";return}
  const lines=raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean),title=lines[0]||"Inklistrat recept";
  let inInstructions=false,ingredients=[],instructions=[],portion=4;
  for(const line of lines.slice(1)){
    const p=line.match(/(?:portioner|personer|servings?)\s*[:\-]?\s*(\d+(?:[.,]\d+)?)/i);if(p)portion=Number(p[1].replace(",","."))||4;
    if(/^(gör så här|instruktioner|tillagning|method|directions)/i.test(line)){inInstructions=true;continue}
    if(/^(ingredienser|ingredients)/i.test(line))continue;
    if(inInstructions)instructions.push(line.replace(/^\d+[.)]\s*/,""));else ingredients.push({text:line.replace(/^[-•]\s*/,""),checked:false});
  }
  current={id:null,title,url:$("recipeUrl").value.trim(),basePortions:portion,portions:portion,ingredients,instructions,meta:"Inläst från inklistrad text"};
  render();$("fetchStatus").textContent="Texten har delats upp. Kontrollera att ingredienser och steg hamnat rätt.";
}
function saveRecipe(){
  current.title=safeText($("recipeTitle").value)||"Namnlöst recept";current.url=$("recipeUrl").value.trim();
  if(!current.ingredients.length&&!current.instructions.length){$("fetchStatus").textContent="Det finns inget recept att spara ännu.";return}
  const list=readLibrary(),idx=list.findIndex(x=>x.id===current.id);
  if(!current.id)current.id=crypto.randomUUID?crypto.randomUUID():String(Date.now());
  const copy=JSON.parse(JSON.stringify(current));if(idx>=0)list[idx]=copy;else list.unshift(copy);
  writeLibrary(list);$("fetchStatus").textContent="Receptet är sparat på den här enheten.";
}
function loadRecipe(id){const r=readLibrary().find(x=>x.id===id);if(!r)return;current=JSON.parse(JSON.stringify(r));$("library").classList.add("hidden");render()}
function showLibrary(){
  const host=$("libraryItems");host.innerHTML="";const list=readLibrary();if(!list.length)host.textContent="Inga sparade recept ännu.";
  list.forEach(r=>{
    const row=document.createElement("div");row.className="library-item";const info=document.createElement("div"),name=document.createElement("strong"),meta=document.createElement("small");
    name.textContent=r.title;meta.textContent=`${r.ingredients.length} ingredienser · ${r.portions} portioner`;info.append(name,meta);
    const actions=document.createElement("div"),open=document.createElement("button"),del=document.createElement("button");
    open.className="secondary";open.textContent="Öppna";open.onclick=()=>loadRecipe(r.id);
    del.className="quiet";del.textContent="Ta bort";del.onclick=()=>{writeLibrary(readLibrary().filter(x=>x.id!==r.id));showLibrary()};
    actions.append(open,del);row.append(info,actions);host.append(row);
  });
  $("library").classList.remove("hidden");
}
function exportLibrary(){
  const blob=new Blob([JSON.stringify({format:"receptkoket",version:1,recipes:readLibrary()},null,2)],{type:"application/json"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="receptkoket-recept.json";a.click();URL.revokeObjectURL(a.href);
}
async function importLibrary(file){
  try{
    const data=JSON.parse(await file.text()),incoming=Array.isArray(data)?data:data.recipes;if(!Array.isArray(incoming))throw Error();
    const byId=new Map(readLibrary().map(x=>[x.id,x]));
    incoming.forEach(r=>{if(r&&r.title&&Array.isArray(r.ingredients)&&Array.isArray(r.instructions)){if(!r.id)r.id=String(Date.now()+Math.random());byId.set(r.id,r)}});
    writeLibrary([...byId.values()]);$("fetchStatus").textContent=`Importerade ${incoming.length} recept.`;
  }catch{$("fetchStatus").textContent="Filen kunde inte importeras. Välj en Receptköket-export."}
}
async function toggleWake(){
  try{
    if(wakeLock){await wakeLock.release();wakeLock=null}
    else if("wakeLock"in navigator){wakeLock=await navigator.wakeLock.request("screen");wakeLock.addEventListener("release",()=>{wakeLock=null;updateWakeButton()})}
    else{$("fetchStatus").textContent="Den här webbläsaren stöder inte skärmlåsning."}
  }catch{$("fetchStatus").textContent="Kunde inte aktivera skärmlåsning. Kontrollera HTTPS och att sidan är aktiv."}
  updateWakeButton();
}
function updateWakeButton(){$("wakeBtn").textContent=`☀ Håll skärmen vaken: ${wakeLock?"På":"Av"}`;$("wakeBtn").setAttribute("aria-pressed",String(!!wakeLock))}
$("fetchBtn").onclick=fetchRecipe;$("smartImportBtn").onclick=smartImport;$("parseTextBtn").onclick=parsePastedText;
$("saveBtn").onclick=saveRecipe;$("libraryBtn").onclick=showLibrary;$("closeLibrary").onclick=()=>$("library").classList.add("hidden");
$("exportBtn").onclick=exportLibrary;$("importFile").onchange=e=>{if(e.target.files[0])importLibrary(e.target.files[0]);e.target.value=""};
$("portionMinus").onclick=()=>{$("portions").value=Math.max(.5,Number($("portions").value)-.5);current.portions=Number($("portions").value);render()};
$("portionPlus").onclick=()=>{$("portions").value=Number($("portions").value)+.5;current.portions=Number($("portions").value);render()};
$("portions").onchange=()=>{current.portions=Math.max(.5,Number($("portions").value)||current.basePortions);render()};
$("recipeTitle").onchange=()=>current.title=$("recipeTitle").value;$("wakeBtn").onclick=toggleWake;
$("newBtn").onclick=()=>{current={id:null,title:"Mitt recept",url:"",basePortions:4,portions:4,ingredients:[],instructions:[],meta:""};$("rawRecipe").value="";$("fetchStatus").textContent="Nytt recept. Klistra in en länk eller recepttext.";render()};
$("screenBtn").onclick=()=>{document.body.classList.toggle("wide-mode");const wide=document.body.classList.contains("wide-mode");$("screenBtn").textContent=`Skärmläge: ${wide?"extra brett":"normalt"}`};
window.addEventListener("beforeunload",()=>{if(wakeLock)wakeLock.release()});
document.addEventListener("visibilitychange",async()=>{if(document.visibilityState==="visible"&&wakeLock){try{wakeLock=await navigator.wakeLock.request("screen");updateWakeButton()}catch{}}});
if("serviceWorker"in navigator&&location.protocol.startsWith("http"))navigator.serviceWorker.register("./sw.js").catch(()=>{});
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstall=e;$("installBtn").classList.remove("hidden")});
$("installBtn").onclick=async()=>{if(deferredInstall){deferredInstall.prompt();deferredInstall=null}};
updateSavedCount();render();
