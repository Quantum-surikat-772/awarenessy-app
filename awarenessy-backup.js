// Read-only backup core. No network, no storage writes.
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
function download(storage){
 const backup=snapshot(storage);
 const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json"});
 const url=URL.createObjectURL(blob);
 const a=document.createElement("a");
 a.href=url;
 a.download="awarenessy-backup-"+backup.createdAt.replace(/[:.]/g,"-")+".json";
 document.body.appendChild(a);
 try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
 return backup;
}
root.AwarenessyBackup={snapshot,download};
})(globalThis);
