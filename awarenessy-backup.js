// Backup and guarded restore core. No network.
(function(root){
"use strict";
const keys=["awarenessy_entries","awarenessy_discovered_clusters","awarenessy_dreamteka","lang","awarenessy_reminder_minutes","dream_intro_seen"];
function snapshot(storage, now=new Date()){
 const data=Object.fromEntries(keys.map(k=>[k,storage.getItem(k)]));
 for(const k of keys.slice(0,3)){
  if(data[k]===null) continue;
  const v=JSON.parse(data[k]);
  if(k==="awarenessy_dreamteka" ? (!v||typeof v!=="object"||Array.isArray(v)) : !Array.isArray(v)) throw new Error("Invalid archive: "+k);
 }
 return {format:"awarenessy-backup",version:1,createdAt:now.toISOString(),data};
}
function download(storage){return downloadArchive(snapshot(storage));}
function downloadArchive(backup){
 backup=validate(backup);
 const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json"});
 const url=URL.createObjectURL(blob);
 const a=document.createElement("a");
 a.href=url;
 a.download="awarenessy-backup-"+backup.createdAt.replace(/[:.]/g,"-")+".json";
 document.body.appendChild(a);
 try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
 return backup;
}
function validate(input){
 const b=typeof input==="string"?JSON.parse(input):input;
 if(!b||b.format!=="awarenessy-backup"||b.version!==1||!Number.isFinite(Date.parse(b.createdAt))||!b.data||typeof b.data!=="object") throw new Error("Invalid backup");
 if(Object.keys(b.data).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(b.data,k)||!(b.data[k]===null||typeof b.data[k]==="string"))) throw new Error("Invalid keys");
 const data=Object.fromEntries(keys.map(k=>[k,b.data[k]]));
 for(const k of keys.slice(0,3)){
  if(data[k]===null)continue;
  const v=JSON.parse(data[k]);
  if(k!=="awarenessy_dreamteka"){if(!Array.isArray(v)||v.some(x=>!x||typeof x!=="object"||Array.isArray(x)))throw new Error("Invalid records");continue;}
  if(!v||typeof v!=="object"||Array.isArray(v))throw new Error("Invalid dream archive");
  for(const field of ["dreams","quickNotes","sessions","sleepSessions"])if(field in v&&(!Array.isArray(v[field])||v[field].some(x=>!x||typeof x!=="object"||Array.isArray(x))))throw new Error("Invalid dream records");
  if("researchByDreamId" in v){const m=v.researchByDreamId;if(!m||typeof m!=="object"||Array.isArray(m)||Object.values(m).some(x=>!x||!Array.isArray(x.locations)||x.locations.some(y=>!y||typeof y!=="object")))throw new Error("Invalid research");}
 }
 if(data.lang!==null&&!["ru","en","es"].includes(data.lang))throw new Error("Invalid language");
 return {format:b.format,version:1,createdAt:b.createdAt,data};
}
const journal="awarenessy_restore_safety", pending="awarenessy_restore_pending";
function apply(storage,target){
 for(const k of keys){if(target.data[k]===null)storage.removeItem(k);else storage.setItem(k,target.data[k]);}
 if(keys.some(k=>storage.getItem(k)!==target.data[k]))throw new Error("Verification failed");
}
function recover(storage){
 if(storage.getItem(pending)===null)return false;
 const marker=storage.getItem(pending);const raw=storage.getItem(marker==="1"?journal:marker);const before=raw===null?null:validate(raw);if(!before)throw new Error("Missing safety archive");
 apply(storage,before);
 storage.removeItem(pending);
 return true;
}
function restore(storage,input,expected){
 const target=validate(input),before=validate(snapshot(storage));
 if(!expected||keys.some(k=>before.data[k]!==expected.data[k]))throw new Error("Current data changed");
 if(storage.getItem(pending)!==null)throw new Error("Pending restore");
 let slot=journal+"_"+before.createdAt;let i=0;while(storage.getItem(slot)!==null)slot=journal+"_"+before.createdAt+"_"+(++i);
 storage.setItem(slot,JSON.stringify(before));
 if(keys.some(k=>validate(storage.getItem(slot)).data[k]!==before.data[k]))throw new Error("Safety verification failed");
 storage.setItem(pending,slot);
 try{
  apply(storage,target);
  storage.removeItem(pending);
 }catch(e){
  try{recover(storage);}catch(rollback){throw new Error("Rollback failed; safety copy retained");}
  throw e;
 }
 return before;
}
function safetyList(storage){const result=[];for(let i=0;i<storage.length;i++){const k=storage.key(i);if(k===journal||k?.startsWith(journal+"_"))result.push({key:k,archive:validate(storage.getItem(k))});}return result.sort((a,b)=>b.archive.createdAt.localeCompare(a.archive.createdAt)||b.key.localeCompare(a.key));}
function safety(storage){return safetyList(storage)[0]?.archive??null;}

// Pure merge preview. No storage writes. Unresolved conflicts block the result.
function planMerge(current,incoming,choices={}){
 const left=validate(current),right=validate(incoming);
 const conflicts=[],stats={added:0,identical:0,conflicts:0};
 const canonical=v=>v===null||typeof v!=="object"?JSON.stringify(v):Array.isArray(v)?"["+v.map(canonical).join(",")+"]":"{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}";
 const equal=(a,b)=>canonical(a)===canonical(b);
 const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 const pick=(kind,id,path,a,b)=>{
  if(equal(a,b))return a;
  const key=JSON.stringify([kind,id,...path]);stats.conflicts++;
  if(!own(choices,key)||!["current","incoming"].includes(choices[key])){conflicts.push({key,kind,id,path,current:a,incoming:b});return a;}
  return choices[key]==="incoming"?b:a;
 };
 const fields=(kind,id,path,a,b,groups)=>{
  const out={...a};
  for(const group of groups){
   const subset=o=>Object.fromEntries(group.filter(k=>own(o,k)).map(k=>[k,o[k]]));
   const selected=pick(kind,id,[...path,group.join("+")],subset(a),subset(b));
   for(const k of group){delete out[k];if(own(selected,k))Object.defineProperty(out,k,{value:selected[k],enumerable:true,writable:true,configurable:true});}
  }
  return out;
 };
 const choose=(kind,id,a,b)=>{
  if(equal(a,b)){stats.identical++;return a;}
  if(kind==="dream"){
   const editable=["title","text"];
   const rest=o=>Object.fromEntries(Object.entries(o).filter(([k])=>!editable.includes(k)));
   if(equal(rest(a),rest(b)))return fields(kind,id,[],a,b,editable.map(k=>[k]));
  }
  if(kind==="research"){
   const omit=["locations","transformations","anomalies","updatedAt"];
   const rest=o=>Object.fromEntries(Object.entries(o).filter(([k])=>!omit.includes(k)));
   const letters=o=>o.locations.map(l=>l.letter);
   if(equal(rest(a),rest(b))&&equal(letters(a),letters(b))&&new Set(letters(a)).size===a.locations.length&&letters(a).every(x=>typeof x==="string")){
    const out={...a};
    const groups=[["time","home","beam","ring","level"],["emotion","energy"],["clusterId","clusterGroup","cluster","clusterCustom","clusterStatus","clusterSource"]];
    out.locations=a.locations.map((loc,i)=>{
     const other=b.locations[i],known=new Set(groups.flat());
     const extra=o=>Object.fromEntries(Object.entries(o).filter(([k])=>!known.has(k)));
     return equal(extra(loc),extra(other))?fields(kind,id,["locations",loc.letter],loc,other,groups):pick(kind,id,["locations",loc.letter],loc,other);
    });
    for(const k of ["transformations","anomalies"]){
     if(!own(a,k)||!own(b,k)){const v=pick(kind,id,[k],{...own(a,k)&&{value:a[k]}},{...own(b,k)&&{value:b[k]}});delete out[k];if(own(v,"value"))out[k]=v.value;continue;}
     if(!a[k]||!b[k]||typeof a[k]!=="object"||typeof b[k]!=="object"||Array.isArray(a[k])||Array.isArray(b[k]))return pick(kind,id,[],a,b);
     out[k]=fields(kind,id,[k],a[k],b[k],[...new Set([...Object.keys(a[k]),...Object.keys(b[k])])].map(x=>[x]));
    }
    if(typeof b.updatedAt==="string"&&(!a.updatedAt||b.updatedAt>a.updatedAt))out.updatedAt=b.updatedAt;
    return out;
   }
  }
  return pick(kind,id,[],a,b);
 };
 const mergeRows=(kind,a,b,identity)=>{
  const m=new Map();
  for(const row of a){const id=identity(row);if(m.has(id))throw Error("Duplicate current identity: "+kind);m.set(id,row);}
  const seen=new Set();
  for(const row of b){const id=identity(row);if(seen.has(id))throw Error("Duplicate incoming identity: "+kind);seen.add(id);if(m.has(id))m.set(id,choose(kind,id,m.get(id),row));else{m.set(id,row);stats.added++;}}
  return [...m.values()];
 };
 const idOf=row=>{if(typeof row.id!=="string"||!row.id)throw Error("Missing record identity");return row.id;};
 const entryId=row=>typeof row.id==="string"&&row.id?"id:"+row.id:"legacy:"+canonical(row);
 const read=(archive,k,fallback)=>JSON.parse(archive.data[k]??fallback);
 const data={...left.data};
 const entries=mergeRows("entry",read(left,keys[0],"[]"),read(right,keys[0],"[]"),entryId);
 const clusters=mergeRows("cluster",read(left,keys[1],"[]"),read(right,keys[1],"[]"),idOf);
 const a=read(left,keys[2],"{}"),b=read(right,keys[2],"{}");
 const known=new Set(["dreams","quickNotes","sessions","researchByDreamId","lastDreamNumber","activeSessionId"]);
 for(const k of [...Object.keys(a),...Object.keys(b)])if(!known.has(k))throw Error("Unsupported dream archive field: "+k);
 const d={...a};
 for(const k of ["sessions","quickNotes"])d[k]=mergeRows(k,a[k]||[],b[k]||[],idOf);
 // Global numbers are display labels, not identities. Ignore them in conflict comparison.
 const strip=row=>{const {globalNumber,...rest}=row;return rest;};
 const oldDreams=a.dreams||[],newDreams=b.dreams||[];
 const merged=mergeRows("dream",oldDreams.map(strip),newDreams.map(strip),idOf);
 const oldNumbers=new Map(oldDreams.map(x=>[x.id,x.globalNumber]));
 const newNumbers=new Map(newDreams.map(x=>[x.id,x.globalNumber]));
 const used=new Set();let max=Math.max(0,...[a.lastDreamNumber,b.lastDreamNumber,...oldNumbers.values(),...newNumbers.values()].filter(n=>Number.isSafeInteger(n)&&n>0));
 d.dreams=merged.map(row=>{let n=oldNumbers.get(row.id)??newNumbers.get(row.id);if(!Number.isSafeInteger(n)||n<1||used.has(n)){if(max>=Number.MAX_SAFE_INTEGER)throw Error("Number overflow");n=++max;}used.add(n);return {...row,globalNumber:n};});
 d.lastDreamNumber=max;
 const research=(v)=>Object.entries(v.researchByDreamId||{}).map(([id,row])=>{if(row.dreamId!==id)throw Error("Research identity mismatch");return row;});
 d.researchByDreamId=Object.fromEntries(mergeRows("research",research(a),research(b),row=>row.dreamId).map(row=>[row.dreamId,row]));
 const sessions=new Set(d.sessions.map(idOf));
 for(const row of [...d.dreams,...d.quickNotes,...Object.values(d.researchByDreamId)])if(row.sessionId!=null&&!sessions.has(row.sessionId))throw Error("Missing session reference");
 if(d.activeSessionId!=null&&!sessions.has(d.activeSessionId))throw Error("Missing active session");
 // Validate only a resolved candidate: provisional choices can temporarily disagree.
 if(!conflicts.length){
  const dreams=new Map(d.dreams.map(row=>[row.id,row]));
  const customIds=new Set(clusters.map(idOf));
  for(const row of Object.values(d.researchByDreamId)){
   const dream=dreams.get(row.dreamId);
   if(dream&&((dream.sessionId??null)!==(row.sessionId??null)||(dream.dreamIndex!=null&&row.dreamIndex!=null&&dream.dreamIndex!==row.dreamIndex)))throw Error("Dream/research reference mismatch");
   const letters=new Set();
   for(const loc of row.locations){
    if(typeof loc.letter!=="string"||!loc.letter||letters.has(loc.letter))throw Error("Invalid perception bubble identity");
    letters.add(loc.letter);
    if((loc.clusterSource==="nok"||String(loc.clusterId||"").startsWith("nok_"))&&!customIds.has(loc.clusterId))throw Error("Missing custom cluster reference");
   }
   for(const k of ["transformations","anomalies"]){
    if(!own(row,k))continue;
    const counts=row[k];
    if(!counts||typeof counts!=="object"||Array.isArray(counts))throw Error("Invalid observation map");
    for(const [letter,n] of Object.entries(counts))if(!letters.has(letter)||!(n===null||Number.isSafeInteger(n)&&n>=0))throw Error("Invalid observation reference or count");
   }
  }
 }

 for(const [k,v] of [[keys[0],entries],[keys[1],clusters],[keys[2],d]])data[k]=JSON.stringify(v);
 return {stats,conflicts,result:conflicts.length?null:validate({...left,data})};
}
function sameExperience(a,b){
 const left=validate(a),right=validate(b);
 return keys.slice(0,3).every(k=>left.data[k]===right.data[k]);
}
function commitMerge(storage,base,incoming,choices){
 const expected=validate(snapshot(storage));
 if(!sameExperience(base,expected))throw Error("Current experience changed");
 const plan=planMerge(expected,incoming,choices);
 if(!plan.result)throw Error('Unresolved merge');
 return restore(storage,plan.result,expected);
}
root.AwarenessyBackup={sameExperience,commitMerge,planMerge,snapshot,download,downloadArchive,validate,restore,safety,recover,safetyList};
})(globalThis);
