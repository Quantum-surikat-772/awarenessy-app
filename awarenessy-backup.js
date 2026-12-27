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
 const before=safety(storage);if(!before)throw new Error("Missing safety archive");
 apply(storage,before);
 storage.removeItem(pending);
 return true;
}
function restore(storage,input,expected){
 const target=validate(input),before=validate(snapshot(storage));
 if(!expected||keys.some(k=>before.data[k]!==expected.data[k]))throw new Error("Current data changed");
 if(storage.getItem(journal)!==null||storage.getItem(pending)!==null)throw new Error("Previous safety copy exists");
 storage.setItem(journal,JSON.stringify(before));
 if(keys.some(k=>safety(storage).data[k]!==before.data[k]))throw new Error("Safety verification failed");
 storage.setItem(pending,"1");
 try{
  apply(storage,target);
  storage.removeItem(pending);
 }catch(e){
  try{recover(storage);}catch(rollback){throw new Error("Rollback failed; safety copy retained");}
  throw e;
 }
 return before;
}
function safety(storage){const raw=storage.getItem("awarenessy_restore_safety");return raw===null?null:validate(raw);}
root.AwarenessyBackup={snapshot,download,downloadArchive,validate,restore,safety,recover};
})(globalThis);
