const $=id=>document.getElementById(id);
const STORE_KEY="receptkoket.v1.recipes";
let current={id:null,title:"Mitt recept",url:"",basePortions:4,portions:4,ingredients:[],instructions:[],meta:""};
let wakeLock=null, deferredInstall=null;

function safeText(s){return String(s??"").replace(/\s+/g," ").trim()}
function readLibrary(){try{return JSON.parse(localStorage.getItem(STORE_KEY)||"[]")}catch{return []}}
function writeLibrary(items){localStorage.setItem(STORE_KEY,JSON.stringify(items));updateSavedCount()}
function updateSavedCount(){$("savedCount").textContent=`(${readLibrary().length})`}
function render(){
  $("recipeTitle").value=current.title;$("recipeUrl").value=current.url||"";
  $("portions").value=current.portions;$("recipeMeta").textContent=current.meta||`Grundrecept: ${current.basePortions} portioner`;
  $("ingredientCount").textContent=current.ingredients.length;
  const ul=$("ingredients");ul.innerHTML="";
  if(!current.ingredients.length)ul.innerHTML='<li class="empty">Dina ingredienser visas här.</li>';
  current.ingredients.forEach((it,i)=>{
    const li=document.createElement("li"),label=document.createElement("label"),cb=document.createElement("input"),span=document.createElement("span");
    label.className="ingredient"+(it.checked?" checked":"");cb.type="checkbox";cb.checked=!!it.checked;cb.addEventListener("change",()=>{current.ingredients[i].checked=cb.checked;render()});
    span.textContent=scaleIngredient(it.text,current.basePortions,current.portions);label.append(cb,span);li.append(label);ul.append(li);
  });
  const ol=$("instructions");ol.innerHTML="";
  if(!current.instructions.length)ol.innerHTML='<li class="empty">Instruktionerna visas här.</li>';
  current.instructions.forEach(t=>{const li=document.createElement("li");li.textContent=t;ol.append(li)});
}
function scaleIngredient(text,base,target){
  const ratio=Number(target)/Number(base); if(!Number.isFinite(ratio)||ratio===1)return text;
  // Scale only a leading numeric quantity; preserve units and the remainder.
  return text.replace(/^(\s*)(\d+(?:[.,]\d+)?)(?=\s|$)/,(m,space,num)=>{
    const value=Number(num.replace(",","."))*ratio;return space+formatNumber(value);
  });
}
function formatNumber(n){if(Math.abs(n-Math.round(n))<.001)return String(Math.round(n));return String(Math.round(n*100)/100).replace(".",",")}
function parseRecipeObject(obj,url){
  const recipe=Array.isArray(obj)?obj[0]:obj;
  const ingredients=(recipe.recipeIngredient||recipe.ingredients||[]).map(x=>({text:safeText(x),checked:false})).filter(x=>x.text);
  let steps=[];
  const raw=recipe.recipeInstructions||recipe.instructions||[];
  function collect(v){if(typeof v==="string"){if(safeText(v))steps.push(safeText(v))}else if(Array.isArray(v))v.forEach(collect);else if(v&&typeof v==="object"){if(v.text)collect(v.text);else if(v.itemListElement)collect(v.itemListElement)}}
  collect(raw);
  const servings=recipe.recipeYield??recipe.yield??4;
  const match=String(Array.isArray(servings)?servings[0]:servings).match(/\d+(?:[.,]\d+)?/);
  const portions=match?Number(match[0].replace(",",".")):4;
  current={id:null,title:safeText(recipe.name)||"Importerat recept",url:url||"",basePortions:portions||4,portions:portions||4,ingredients,instructions:steps,meta:recipe.totalTime?`Total tid: ${recipe.totalTime}`:""};
  render();$("fetchStatus").textContent=`Receptet lästes in. ${ingredients.length} ingredienser och ${steps.length} steg hittades.`;
}
function findRecipeJsonLd(html){
  const doc=new DOMParser().parseFromString(html,"text/html");
  const scripts=[...doc.querySelectorAll('script[type="application/ld+json"]')];
  for(const s of scripts){try{
    const data=JSON.parse(s.textContent);
    const stack=[data];while(stack.length){const x=stack.pop();if(!x)continue;if(Array.isArray(x)){stack.push(...x);continue}if(typeof x==="object"){const types=[].concat(x["@type"]||[]);if(types.includes("Recipe"))return x;if(x["@graph"])stack.push(x["@graph"]);for(const [k,v] of Object.entries(x))if(k!=="@graph"&&typeof v==="object")stack.push(v)}}
  }catch{}}
  return null;
}
async function fetchRecipe(){
  const url=safeText($("recipeUrl").value);if(!url){$("fetchStatus").textContent="Klistra först in en webbadress.";return}
  try{const parsed=new URL(url);if(!["http:","https:"].includes(parsed.protocol))throw Error("Ogiltig adress")}
  catch{$("fetchStatus").textContent="Kontrollera webbadressen.";return}
  $("fetchStatus").textContent="Försöker läsa receptet direkt från webbplatsen…";
  try{
    const response=await fetch(url,{mode:"cors",credentials:"omit"});if(!response.ok)throw Error("Webbplatsen svarade inte");
    const html=await response.text(),recipe=findRecipeJsonLd(html);if(!recipe)throw Error("Hittade ingen strukturerad receptdata");
    parseRecipeObject(recipe,url);
  }catch(e){
    $("fetchStatus").textContent="Webbplatsen tillåter inte direkt hämtning eller saknar läsbar receptdata. Öppna sidan, kopiera receptets text och klistra in den under «Klistra in recepttext manuellt». Serverstöd kan läggas till senare.";
  }
}
function parsePastedText(){
  const raw=$("rawRecipe").value.trim();if(!raw){$("fetchStatus").textContent="Klistra in recepttext först.";return}
  const lines=raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const title=lines[0]||"Inklistrat recept";let inInstructions=false,ingredients=[],instructions=[],portion=4;
  for(const line of lines.slice(1)){
    const low=line.toLowerCase();
    const p=line.match(/(?:portioner|personer|servings?)\s*[:\-]?\s*(\d+(?:[.,]\d+)?)/i);if(p)portion=Number(p[1].replace(",","."))||4;
    if(/^(gör så här|instruktioner|tillagning|method|directions)/i.test(low)){inInstructions=true;continue}
    if(/^(ingredienser|ingredients)/i.test(low))continue;
    if(inInstructions)instructions.push(line.replace(/^\d+[\.\)]\s*/,""));
    else ingredients.push({text:line.replace(/^[-•]\s*/,""),checked:false});
  }
  current={id:null,title, url:$("recipeUrl").value.trim(),basePortions:portion,portions:portion,ingredients,instructions,meta:"Inläst från inklistrad text"};
  render();$("fetchStatus").textContent="Texten har delats upp. Kontrollera gärna att ingredienser och steg hamnat rätt.";
}
function saveRecipe(){
  current.title=safeText($("recipeTitle").value)||"Namnlöst recept";current.url=$("recipeUrl").value.trim();
  if(!current.ingredients.length&&!current.instructions.length){$("fetchStatus").textContent="Det finns inget recept att spara ännu.";return}
  const list=readLibrary(),idx=list.findIndex(x=>x.id===current.id);
  if(!current.id)current.id=crypto.randomUUID?crypto.randomUUID():String(Date.now());
  const copy=JSON.parse(JSON.stringify(current));if(idx>=0)list[idx]=copy;else list.unshift(copy);writeLibrary(list);
  $("fetchStatus").textContent="Receptet är sparat på den här enheten.";
}
function loadRecipe(id){const r=readLibrary().find(x=>x.id===id);if(!r)return;current=JSON.parse(JSON.stringify(r));$("library").classList.add("hidden");render()}
function showLibrary(){
  const host=$("libraryItems");host.innerHTML="";const list=readLibrary();
  if(!list.length)host.textContent="Inga sparade recept ännu.";
  list.forEach(r=>{const row=document.createElement("div");row.className="library-item";const info=document.createElement("div"),name=document.createElement("strong"),meta=document.createElement("small");name.textContent=r.title;meta.textContent=`${r.ingredients.length} ingredienser · ${r.portions} portioner`;info.append(name,meta);
    const actions=document.createElement("div"),open=document.createElement("button"),del=document.createElement("button");open.className="secondary";open.textContent="Öppna";open.onclick=()=>loadRecipe(r.id);del.className="quiet";del.textContent="Ta bort";del.onclick=()=>{writeLibrary(readLibrary().filter(x=>x.id!==r.id));showLibrary()};actions.append(open,del);row.append(info,actions);host.append(row)});
  $("library").classList.remove("hidden");
}
function exportLibrary(){const blob=new Blob([JSON.stringify({format:"receptkoket",version:1,recipes:readLibrary()},null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="receptkoket-recept.json";a.click();URL.revokeObjectURL(a.href)}
async function importLibrary(file){try{const data=JSON.parse(await file.text());const incoming=Array.isArray(data)?data:data.recipes;if(!Array.isArray(incoming))throw Error();const byId=new Map(readLibrary().map(x=>[x.id,x]));incoming.forEach(r=>{if(r&&r.title&&Array.isArray(r.ingredients)&&Array.isArray(r.instructions)){if(!r.id)r.id=String(Date.now()+Math.random());byId.set(r.id,r)}});writeLibrary([...byId.values()]);$("fetchStatus").textContent=`Importerade ${incoming.length} recept.`}catch{$("fetchStatus").textContent="Filen kunde inte importeras. Välj en Receptköket-export."}}
async function toggleWake(){try{if(wakeLock){await wakeLock.release();wakeLock=null}else if("wakeLock" in navigator){wakeLock=await navigator.wakeLock.request("screen");wakeLock.addEventListener("release",()=>{wakeLock=null;updateWakeButton()})}else{$("fetchStatus").textContent="Den här webbläsaren stöder inte skärmlåsning."}}catch{$("fetchStatus").textContent="Kunde inte aktivera skärmlåsning. Kontrollera att sidan är aktiv och körs via HTTPS."}updateWakeButton()}
function updateWakeButton(){$("wakeBtn").textContent=`☀ Håll skärmen vaken: ${wakeLock?"På":"Av"}`;$("wakeBtn").setAttribute("aria-pressed",String(!!wakeLock))}
$("fetchBtn").onclick=fetchRecipe;$("parseTextBtn").onclick=parsePastedText;$("saveBtn").onclick=saveRecipe;$("libraryBtn").onclick=showLibrary;$("closeLibrary").onclick=()=>$("library").classList.add("hidden");$("exportBtn").onclick=exportLibrary;$("importFile").onchange=e=>{if(e.target.files[0])importLibrary(e.target.files[0]);e.target.value=""};
$("portionMinus").onclick=()=>{$("portions").value=Math.max(.5,Number($("portions").value)-.5);current.portions=Number($("portions").value);render()};
$("portionPlus").onclick=()=>{$("portions").value=Number($("portions").value)+.5;current.portions=Number($("portions").value);render()};
$("portions").onchange=()=>{current.portions=Math.max(.5,Number($("portions").value)||current.basePortions);render()};
$("recipeTitle").onchange=()=>current.title=$("recipeTitle").value;$("wakeBtn").onclick=toggleWake;
$("newBtn").onclick=()=>{current={id:null,title:"Mitt recept",url:"",basePortions:4,portions:4,ingredients:[],instructions:[],meta:""};$("rawRecipe").value="";$("fetchStatus").textContent="Nytt recept. Klistra in en länk eller recepttext.";render()};
$("screenBtn").onclick=()=>{document.body.classList.toggle("wide-mode");const wide=document.body.classList.contains("wide-mode");$("screenBtn").textContent=`Skärmläge: ${wide?"extra brett":"normalt"}`};
window.addEventListener("beforeunload",()=>{if(wakeLock)wakeLock.release()});
document.addEventListener("visibilitychange",async()=>{if(document.visibilityState==="visible"&&wakeLock){try{wakeLock=await navigator.wakeLock.request("screen");updateWakeButton()}catch{}}});
if("serviceWorker" in navigator && location.protocol.startsWith("http"))navigator.serviceWorker.register("./sw.js").catch(()=>{});
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstall=e;$("installBtn").classList.remove("hidden")});
$("installBtn").onclick=async()=>{if(deferredInstall){deferredInstall.prompt();deferredInstall=null}};
updateSavedCount();render();
