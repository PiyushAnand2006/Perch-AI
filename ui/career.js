let careerTab = "Resume", jobFeed = [], jobQuery = "", jobMode = "Saved", portraitSource;
function careerState() {
  return read("career",{resume:{name:"",contact:"",summary:"",skills:"",experience:"",education:""},jobs:[],portrait:""});
}
function saveCareer(state) { return store("career",state); }
function careerPage() {
  const state=careerState();
  $("body").innerHTML='<p class="hint">Manage your résumé, job applications and profile photo on this PC.</p>'+
    '<div class="filters" id="careerTabs">'+["Resume","Jobs","Headshot"].map(t=>
      '<button class="'+(t===careerTab?"active":"")+'" data-tab="'+t+'">'+t+'</button>').join("")+'</div>'+
    '<section id="careerContent"></section>';
  $("careerTabs").querySelectorAll("button").forEach(b=>b.onclick=()=>{
    careerTab=b.dataset.tab; careerPage();
  });
  if(careerTab==="Resume") return careerResume(state);
  if(careerTab==="Jobs") return careerJobs(state);
  return careerHeadshot(state);
}
function careerResume(state) {
  const r=state.resume;
  const fields=[["name","Full name"],["contact","Contact and links"],["summary","Professional summary"],
    ["skills","Skills"],["experience","Experience"],["education","Education"]];
  $("careerContent").innerHTML='<h2>Résumé editor</h2><form id="resumeForm">'+fields.map(([id,label],i)=>
    '<label>'+label+(i<2?'<input id="resume-'+id+'" maxlength="300" value="'+esc(r[id])+'">':
      '<textarea id="resume-'+id+'" rows="'+(i>3?5:3)+'" maxlength="8000">'+esc(r[id])+'</textarea>')+'</label>').join("")+
    '<div class="row"><button class="primary">Save résumé</button><button type="button" id="printResume">Print / PDF</button><button type="button" id="libraryResume">Add to Library</button></div></form>';
  function save() {
    for(const [id] of fields) r[id]=$("resume-"+id).value.trim();
    return saveCareer(state);
  }
  $("resumeForm").onsubmit=e=>{e.preventDefault();if(save())notify("Résumé saved.");};
  $("libraryResume").onclick=()=>{
    if(!save())return;
    if(!r.name)return notify("Add your name first.");
    const text=fields.map(([id,label])=>r[id] ? label+"\n"+r[id] : "").filter(Boolean).join("\n\n");
    editDocument({id:uuid(),name:r.name+" · Résumé",text:text.slice(0,30000)});
  };
  $("printResume").onclick=()=>{
    if(!save())return;
    if(!r.name){notify("Add your name before printing.");return;}
    const report=document.createElement("article"); report.id="report";
    const heading=document.createElement("h1");heading.textContent=r.name;report.append(heading);
    const contact=document.createElement("p");contact.textContent=r.contact;report.append(contact);
    for(const [id,label] of fields.slice(2)) if(r[id]){
      const h=document.createElement("h2");h.textContent=label;report.append(h);
      const p=document.createElement("p");p.textContent=r[id];report.append(p);
    }
    document.body.append(report);
    try{window.print();}finally{report.remove();}
  };
}
function careerJobs(state) {
  $("careerContent").innerHTML='<h2>Job board</h2><div class="row">'+
    '<button id="savedJobs">Saved applications</button><button id="browseJobs">Browse remote jobs</button>'+
    '<button id="addJob">Add a job</button></div>'+
    '<p class="hint">Remote listings provided by <a href="https://remotive.com" id="remotiveLink">Remotive</a>. Open each listing to apply.</p>'+
    '<div id="jobSearch"></div><div id="jobRows"></div>';
  $("remotiveLink").onclick=e=>{e.preventDefault();window.perch.manage("open-job",{url:"https://remotive.com"});};
  $("savedJobs").onclick=()=>{jobMode="Saved";careerJobs(careerState());};
  $("browseJobs").onclick=async()=>{
    jobMode="Browse";$("jobRows").textContent="Loading listings…";
    try{
      const result=await window.perch.manage("jobs");
      if(!result.jobs)throw Error();
      jobFeed=result.jobs;
      if(page==="Career" && careerTab==="Jobs" && jobMode==="Browse")careerJobs(careerState());
    }catch{if($("jobRows"))$("jobRows").textContent="Could not load jobs. Check your connection and retry.";}
  };
  $("addJob").onclick=()=>dialog("Add job",
    '<label>Role<input id="jobTitle" maxlength="200" required></label>'+
    '<label>Company<input id="jobCompany" maxlength="160" required></label>'+
    '<label>HTTPS listing URL<input id="jobUrl" type="url" required></label>',"Save job",()=>{
      const url=$("jobUrl").value.trim();
      try{if(new URL(url).protocol!=="https:")throw Error();}catch{notify("Enter an HTTPS URL.");return false;}
      state.jobs.push({id:uuid(),title:$("jobTitle").value.trim(),company:$("jobCompany").value.trim(),url,status:"Saved",notes:""});
      if(!saveCareer(state))return false;
      jobMode="Saved";careerJobs(state);
    });
  if(jobMode==="Browse") {
    $("jobSearch").innerHTML='<label>Filter listings<input id="jobQuery" type="search" value="'+esc(jobQuery)+'" placeholder="Role, company or location"></label>';
    $("jobQuery").oninput=()=>{jobQuery=$("jobQuery").value;drawJobs();};
  }
  function drawJobs(){
    const saved=careerState().jobs;
    const list=jobMode==="Saved"?saved:jobFeed.filter(j=>
      [j.title,j.company,j.location,j.category].join(" ").toLowerCase().includes(jobQuery.toLowerCase()));
    const shown=list.slice(0,100);
    $("jobRows").innerHTML=shown.length?shown.map((j,i)=>
      '<article class="career-card"><h3>'+esc(j.title)+'</h3><p>'+esc(j.company)+
      (j.location?" · "+esc(j.location):"")+'</p><div class="row">'+
      '<button data-open="'+i+'">Open listing</button>'+
      (jobMode==="Saved"?'<button data-edit="'+i+'">Track application</button><small>'+esc(j.status||"Saved")+'</small>':
        '<button data-save="'+i+'">'+(saved.some(s=>s.id===j.id)?"Saved":"Save job")+'</button>')+
      '</div></article>').join(""):'<p class="hint">'+(jobMode==="Saved"?"No saved jobs yet. Browse or add a listing.":"No matching listings.")+'</p>';
    if(list.length>100)$("jobRows").insertAdjacentHTML("beforeend",'<p class="hint">Showing the first 100 results. Refine the filter.</p>');
    $("jobRows").querySelectorAll("[data-open]").forEach(b=>b.onclick=async()=>{
      try{const r=await window.perch.manage("open-job",{url:shown[+b.dataset.open].url});if(r.error)throw Error();}
      catch{notify("Could not open this listing.");}
    });
    $("jobRows").querySelectorAll("[data-save]").forEach(b=>b.onclick=()=>{
      const j=shown[+b.dataset.save], next=careerState();
      if(!next.jobs.some(s=>s.id===j.id)){next.jobs.push({...j,status:"Saved",notes:""});if(saveCareer(next))drawJobs();}
    });
    $("jobRows").querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>{
      const j=shown[+b.dataset.edit];
      dialog("Track application",select("jobStatus","Status",["Saved","Applied","Interview","Offer","Closed"].map(x=>[x,x]),j.status)+
        '<label>Notes<textarea id="jobNotes" rows="4" maxlength="3000">'+esc(j.notes)+'</textarea></label>'+
        '<label class="check"><input id="removeJob" type="checkbox">Remove from tracker</label>',"Save",()=>{
          const next=careerState(), item=next.jobs.find(s=>s.id===j.id);
          if($("removeJob").checked) next.jobs=next.jobs.filter(s=>s.id!==j.id);
          else {item.status=$("jobStatus").value;item.notes=$("jobNotes").value;}
          if(!saveCareer(next))return false;
          careerJobs(next);
        });
    });
  }
  drawJobs();
}
function careerHeadshot(state) {
  $("careerContent").innerHTML='<h2>Headshot studio</h2><p class="hint">Crop a photo locally. Drag the preview to reposition it. Images stay on this PC.</p>'+
    '<label>Choose photo<input type="file" id="photoFile" accept="image/png,image/jpeg,image/webp"></label>'+
    '<label>Crop zoom<input id="photoZoom" type="range" min="1" max="3" step=".1" value="1"></label>'+
    '<canvas id="photoCanvas" width="512" height="512" class="portrait-canvas"></canvas>'+
    '<div class="row"><button id="savePhoto" class="primary">Save crop</button><button id="exportPhoto">Download JPEG</button>'+
    '<button id="removePhoto">Remove saved photo</button></div>';
  const canvas=$("photoCanvas"),ctx=canvas.getContext("2d");
  let centerX=.5,centerY=.5,drag=null;
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  function draw(){
    if(!portraitSource)return;
    const size=Math.min(portraitSource.width,portraitSource.height)/Number($("photoZoom").value);
    const x=clamp(centerX*portraitSource.width-size/2,0,portraitSource.width-size);
    const y=clamp(centerY*portraitSource.height-size/2,0,portraitSource.height-size);
    ctx.clearRect(0,0,512,512);
    ctx.drawImage(portraitSource,x,y,size,size,0,0,512,512);
  }
  function load(src){
    const img=new Image();
    centerX=.5;centerY=.5;
    img.onload=()=>{portraitSource=img;if(canvas.isConnected)draw();};
    img.onerror=()=>notify("Could not read this image.");
    img.src=src;
  }
  portraitSource=null;
  if(state.portrait)load(state.portrait);
  canvas.onpointerdown=e=>{
    if(!portraitSource || e.button!==0)return;
    drag={x:e.clientX,y:e.clientY,cx:centerX,cy:centerY};
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(!drag || !portraitSource)return;
    const size=Math.min(portraitSource.width,portraitSource.height)/Number($("photoZoom").value);
    const scale=size/canvas.getBoundingClientRect().width;
    centerX=clamp(drag.cx-(e.clientX-drag.x)*scale/portraitSource.width,0,1);
    centerY=clamp(drag.cy-(e.clientY-drag.y)*scale/portraitSource.height,0,1);
    draw();
  };
  canvas.onlostpointercapture=()=>{drag=null;};
  $("photoZoom").oninput=draw;
  $("photoFile").onchange=()=>{
    const file=$("photoFile").files[0];if(!file)return;
    if(file.size>12*1024*1024){notify("Choose an image under 12 MB.");return;}
    const reader=new FileReader();reader.onload=()=>load(reader.result);reader.readAsDataURL(file);
  };
  $("savePhoto").onclick=()=>{
    if(!portraitSource)return notify("Choose a photo first.");
    state.portrait=canvas.toDataURL("image/jpeg",.85);
    if(saveCareer(state))notify("Headshot crop saved.");
  };
  $("exportPhoto").onclick=()=>{
    if(!portraitSource)return notify("Choose a photo first.");
    const a=document.createElement("a");a.href=canvas.toDataURL("image/jpeg",.9);a.download="Perch-headshot.jpg";a.click();
  };
  $("removePhoto").onclick=()=>dialog("Remove saved headshot?","<p>The saved crop will be removed from Perch.</p>","Remove",()=>{
    state.portrait="";if(!saveCareer(state))return false;portraitSource=null;careerHeadshot(state);
  });
}
