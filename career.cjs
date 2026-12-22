const {app}=require("electron");
const {shell}=require("electron");
let cache, pending;
async function jobs(){
  if(cache && Date.now()-cache.time<6*60*60*1000) return cache.jobs;
  if(pending) return pending;
  pending=(async()=>{
    const response=await fetch("https://remotive.com/api/remote-jobs",{signal:AbortSignal.timeout(20000)});
    if(!response.ok) throw Error("Job feed unavailable.");
    const data=await response.json();
    if(!Array.isArray(data.jobs)) throw Error("Invalid job feed.");
    const rows=data.jobs.slice(0,1000).map(j=>({
      id:String(j.id),title:String(j.title||"").slice(0,200),
      company:String(j.company_name||"").slice(0,160),
      location:String(j.candidate_required_location||"Worldwide").slice(0,160),
      category:String(j.category||"").slice(0,100),url:String(j.url||""),
      date:String(j.publication_date||"").slice(0,32)
    })).filter(j=>/^https:\/\/(www\.)?remotive\.com\//i.test(j.url));
    cache={time:Date.now(),jobs:rows}; return rows;
  })();
  try{return await pending;}finally{pending=null;}
}
async function openJob(raw){
  const url=new URL(raw);
  if(url.protocol!=="https:" || url.username || url.password) throw Error("Use an HTTPS job link.");
  await shell.openExternal(url.href);
}
module.exports={jobs,openJob};
