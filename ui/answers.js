// Shared by the session renderer and the offline regression tests.
const AnswerGuide = (() => {
  const askOf = a => (a?.question || a?.heard || "").trim();
  const clipped = (s, n) => s.length<=n ? s : s.slice(0,n-1).trimEnd()+"…";
  const ordinal = /\b(?:the |your )?(first|second|third|fourth|fifth|last|former|latter|1st|2nd|3rd|4th|5th)\s+(?:one|point|option|approach|step|method|solution|part|item|example|idea|alternative|reason|suggestion|strategy|bullet|choice|way|component|trade.?off)s?\b|\b(former|latter)\b|\b(?:item|option|point|step|number|approach|solution)\s*#?(one|two|three|four|five|[1-5])\b/i;
  function position(q) {
    const found=q.match(ordinal);
    if (!found) return 0;
    const word=(found[1]||found[2]||found[3]).toLowerCase();
    if (word==="last") return -1;
    return [["first","former","1st","one","1"],["second","latter","2nd","two","2"],
      ["third","3rd","three","3"],["fourth","4th","four","4"],["fifth","5th","five","5"]]
      .findIndex(group=>group.includes(word))+1;
  }
  const bullet = /^\s*(?:[-*•‣]|\d{1,2}[.)])\s+/u;
  const sentences = text => text.replace(/\s+/g," ").split(/(?<=[?!。]|[a-z0-9)]\.)\s+(?=[A-Z0-9])/u);
  function points(text) {
    const plain=text.replace(/```[\s\S]*?(?:```|$)/g,"").replace(/\*\*/g,"").trim();
    const list=plain.split(/\n|\s+(?=\d[.)]\s)/).filter(x=>bullet.test(x)).map(x=>x.replace(bullet,"").trim());
    if (list.length>=2) return list;
    const parts=sentences(plain);
    const pair=parts[0]?.match(/(?:\bare\b|\binclude\b|\buse\b|\busing\b|\bchoose\b|:)\s+([^.\n]+?)\s+(?:and|or)\s+([^.\n]+)[.!]?$/i);
    if(pair) return [...pair[1].split(/,\s+/),pair[2]].map(s=>s.replace(/,$/,"").trim());
    if (list.length) return list;
    // A summary introduces the points but doesn't count as one of them.
    return parts.length>2 && /\b(?:ways|options|methods|approaches|steps|strategies|solutions)\b/i.test(parts[0]) ? parts.slice(1) : parts;
  }
  function continuation(q) {
    return !!position(q) || /^(?:(?:and|so|then|okay|ok|but)[ ,]+)*(?:what about|how about|why(?: not| so)?|how so|give (?:me )?(?:an|another) example|go on|elaborate|expand|go deeper|more detail|tell me more|continue|explain further|simplify|clarify|the other one|what else|any (?:drawbacks|alternatives|downsides|risks|examples|limitations)|in (?:more detail|simpler terms))(?=[?.!, ]|$)/i.test(q) &&
      !/^why (?:is|does|do|are|can|should|would|did|was|have|must|might)\b/i.test(q);
  }
  function follows(q) {
    if (/^(?:new (?:topic|question)|switching (?:topics|gears)|unrelated|moving on)\b/i.test(q)) return false;
    return continuation(q) || /\b(it|its|that|those|these|them|their|they|this|both|instead|above|earlier|previous|you (?:said|mentioned|suggested|chose|used)|your (?:example|answer|solution|approach|design|code)|in that case|the (?:other|same|alternative|trade.?offs?|downsides?|complexity|cost|impact|result|outcome|bottleneck|drawbacks?|risks?))\b/i.test(q)
      || /^(?:and|but|also|then)\s/i.test(q) || /^(?:can|could|would) you (?:elaborate|expand|clarify|rephrase|give (?:me )?(?:an|another) example|explain further)/i.test(q)
      || /^(?:why|how|when|what|where|who)(?: exactly)?[?.! ]*$/i.test(q);
  }
  function kind(q, star) {
    if (/\b(?:write|generate|implement|show|give|debug|fix|code|program|solve|reverse)\b.*\b(?:code|function|program|algorithm|query|python|javascript|java|c\+\+|sql|array|tree|list|string|sort|search|loop|class|method|implementation)\b|^(?:implement|code|debug)\b|\b(?:coding problem|pseudocode)\b/i.test(q)) return "coding";
    if (/\b(?:architect(?:ure)?|system design|data flow|flowchart|design (?:a |an |the )?(?:scalable |distributed )?(?:system|service|pipeline|platform|api|url|chat|messaging|notification|file|database|video|payment|rate|web|online|search|cache|storage|streaming)|draw .*(?:diagram|flow))\b/i.test(q)) return "design";
    if (star && /\b(?:a time|an example of (?:when|how you)|a situation|your experience|you (?:handled|resolved|overcame|failed|led|managed|disagreed|dealt|solved)|a challenge you|your biggest|your greatest|behavioral|star method)\b/i.test(q)) return "star";
    if (/\b(?:explain|compare|contrast|difference|how (?:does|do|would|can)|trade.?off|technical|debug|optimize|benefits|advantages|strategies|ways to)\b/i.test(q)) return "technical";
    return "direct";
  }

  // Build only from this session. Parent links let the user drill down and
  // return to an earlier point without retaining a second copy of the chat.
  function plan(s,q,cloud=false,anchor=null) {
    q=q.trim();
    const type=kind(q,s.star);
    const past=s.answers.filter(a=>["answer","meeting","ask"].includes(a.action) && a.text?.trim());
    const prev=anchor || past.at(-1);
    const lineStart=prev?.lineCount ?? Math.max(0,s.lines.length-5);
    const spoken=s.lines.slice(lineStart).filter(l=>l.source==="mic").map(l=>l.text).join(" ").trim();
    const follow=!!q && (!!anchor || follows(q) || (!!prev && /^(?:and )?(?:the )?(?:pros and cons|downsides?|drawbacks?|risks?|examples?|alternatives?|performance|complexity|cost|why not|what next)[?.! ]*$/i.test(q)));
    const result={kind:type,format:s.format||"Balanced",memory:"",parentId:null,topic:""};
    if(!follow) return result;
    const chain=[];
    for(let a=prev;a && chain.length<6 && !chain.includes(a);a=a.parentId && past.find(x=>x.id===a.parentId)) chain.push(a);
    const root=chain.at(-1);
    result.parentId=prev?.id || null;
    result.topic=askOf(root);
    if (type==="direct" && prev?.kind==="coding" && /\b(?:code|implement|rewrite|convert|test cases?|fix)\b/i.test(q)) result.kind="coding";
    if (type==="direct" && prev?.kind==="design" && /\b(?:diagram|flow|draw|redesign)\b/i.test(q)) result.kind="design";
    const pos=position(q);
    const context=[];
    if(pos) {
      const sources=spoken ? [spoken,...chain.map(a=>a.text)] : chain.map(a=>a.text);
      for (const source of sources) {
        const options=points(source);
        const focus=options.at(pos===-1 ? -1 : pos-1);
        if (options.length>=2 && focus) {
          const title=focus.match(/^([^:]{3,65}):\s+\S/);
          result.focus=title ? title[1] : clipped(focus,cloud?400:180);
          break;
        }
      }
    }
    result.spoken=!!spoken;
    if (spoken) context.push("Spoken reply: "+spoken.slice(cloud?-800:-200));
    if (result.focus) {
      context.push("Requested point: "+result.focus);
      // A short, unambiguous noun phrase can replace an ordinal directly.
      if (!spoken && result.focus.length<85 && /^[\p{L}\p{N} ()+,'./_-]+$/u.test(result.focus) &&
          /\b(?:what|how|why|when|where|could|would|can|explain|expand|describe|compare|discuss)\b/i.test(q))
        result.resolved=q.replace(ordinal,()=>result.focus.replace(/\.$/,""));
    } else if (prev) {
      if(root!==prev && askOf(root)) context.push("Topic: "+clipped(askOf(root),140));
      if(askOf(prev)) context.push("Previous question: "+clipped(askOf(prev),200));
      if(!spoken || cloud) context.push("Previous suggestion: "+clipped(prev.text,cloud?1200:200));
    }
    result.memory=context.join("\n");
    return result;
  }

  function inline(s,esc) {
    return esc(s).replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>").replace(/`([^`\n]+)`/g,"<code>$1</code>");
  }
  function flow(line) {
    const body=line.replace(/^[*\s#-]*(?:(?:data )?flow|diagram|architecture|path)\s*:?\s*\**\s*/i,"");
    const nodes=body.split(/\s*(?:-{1,2}>|→|=>)\s*/).map(v=>v.replace(/^\[|\]$/g,"").replace(/\*\*/g,"").trim());
    return nodes.length>=2 && nodes.length<=14 && nodes.every(x=>x.length && x.length<=70) ? nodes : null;
  }
  function diagram(nodes,esc) {
    return '<ol class="flow-path" aria-label="Data flow">'+nodes.map(n=>'<li>'+esc(n)+'</li>').join("")+'</ol>';
  }
  function prose(part,meta,esc,done) {
    let content=part.trim();
    if(meta.kind==="design") {
      // Some models put an entire path after an introductory clause.
      content=content.replace(/([^\n:]+):\s*([^\n:]+(?:->|=>|→)[^\n:]+)/g,
        (match,intro,path)=>flow(path) ? intro+":\n"+path : match);
    }
    if (meta.kind==="star")
      content=content.replace(/\s+(?=(?:\*\*)?(?:Task|Action|Result)\s*:)/gi,"\n");
    const rows=content.split(/\n+/).map(line=>line.trim()).filter(Boolean);
    const script=meta.format==="Script + bullets", bullets=meta.format==="Bullet points";
    const full=["Full script","Paragraph"].includes(meta.format);
    const html=[];
    let inList=false,hasLead=false;
    function closeList() { if(inList) html.push("</ul>"); inList=false; }
    function point(line) {
      if(!inList) html.push('<ul class="reply-points">');
      inList=true;
      html.push("<li>"+inline(line,esc)+"</li>");
    }
    for(const original of rows) {
      if (meta.kind==="design" && /^(?:\*\*)?(?:flow|diagram|path|data flow)\s*:(?:\*\*)?$/i.test(original)) continue;
      const line=original.replace(bullet,"").replace(/^(?:Script|Direct answer|Answer)\s*:\s*/i,"").trim();
      if (!line || /^(?:bullet points|key points|script|bullets):?$/i.test(line)) continue;
      const nodes=meta.kind==="design" && flow(line.replace(/\.$/,""));
      const label=line.replace(/^\s*#{1,4}\s*/,"").replace(/\*\*/g,"").match(/^(situation|task|action|result|approach|complexity|space complexity|time complexity|tests?|example|trade.?off|impact|code|solution|components|bottleneck|assumption|cost|risks?)\s*[:–-]\s*(.*)$/i);
      if(nodes) {
        closeList();
        html.push(diagram(nodes,esc));
      } else if(label || /^#{1,4}\s+/.test(line)) {
        closeList();
        const heading=label ? label[1] : line.replace(/^#{1,4}\s+/,"");
        html.push('<div class="reply-section"><strong>'+esc(heading)+'</strong><span>'+inline(label?.[2]||"",esc)+'</span></div>');
        hasLead=true;
      } else if (full) {
        closeList();
        html.push('<span>'+inline(line,esc)+'</span> ');
      } else if (bullets || (script && hasLead) || (!script && bullet.test(original))) {
        for (const item of (bullets && !bullet.test(original) ? sentences(line) : [line])) point(item);
        hasLead=true;
      } else {
        closeList();
        const [lead,...tail]=script ? sentences(line) : [line];
        html.push('<div class="'+(hasLead?"reply-body":"reply-lead")+'">'+inline(lead,esc)+'</div>');
        hasLead=true;
        for(const item of tail) point(item);
      }
    }
    closeList();
    return html.join("");
  }

  // Only display text and known locally generated elements. Model HTML, SVG
  // and diagram syntax are never executed or passed to a third-party renderer.
  function render(text,meta={},esc,done=true) {
    if (meta.kind==="coding" && !text.includes("```")) {
      const start=text.search(/^(?:async\s+)?(?:def |function |class |import |from \S+ import |(?:const|let|var) \w+\s*=|#include|public |private |SELECT\s|fn |func |package )/m);
      if (start>=0) {
        const body=text.slice(start);
        const end=body.search(/\n(?=(?:#+ |[*]{2})?(?:time complexity|space complexity|complexity|explanation|approach|example|test case)\b)/i);
        text=text.slice(0,start)+"```\n"+(end<0 ? body : body.slice(0,end)+"```"+body.slice(end));
      }
    }
    return text.split("```").map((part,i)=>{
      if(!(i%2)) return prose(part,meta,esc,done);
      const code=part.replace(/^(?:[a-zA-Z0-9_+#.-]+)?\r?\n/,"").trimEnd();
      if(meta.kind==="design"){
        const paths=code.split("\n").map(flow).filter(Boolean);
        if(paths.length && paths.length===code.split("\n").length) return paths.map(nodes=>diagram(nodes,esc)).join("");
      }
      return '<pre>'+esc(code).replace(/\b(def|class|function|const|let|var|for|in|if|else|while|return|import|from|public|static|void|int|new|SELECT|FROM|WHERE|async|await|try|catch)\b/g,"<strong>$1</strong>")+'</pre>';
    }).join("");
  }
  return {plan,continuation,kind,points,render,flow};
})();
if (typeof module!=="undefined") module.exports=AnswerGuide;
