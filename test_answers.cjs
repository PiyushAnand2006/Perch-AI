const {test}=require("node:test");
const assert=require("node:assert/strict");
const {plan,continuation,kind,points,render,flow}=require("./ui/answers.js");
const esc=s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
function conversation() {
  return {format:"Script + bullets",star:true,lines:[{source:"system",text:"How could we reduce latency?"}],
    answers:[{action:"answer",id:"r1",heard:"How could we reduce latency?",lineCount:1,
      text:"I would test two changes.\n1. Pool connections.\n2. Compress responses."}]};
}
test("ordinals refer to options even when an introduction lists both",()=>{
  const s=conversation();
  for (const q of ["What about the second one?","And the latter?", "Expand on option two", "The second approach"]) {
    assert.equal(continuation(q),true);
    const p=plan(s,q);
    assert.equal(p.focus,"Compress responses.");
    assert.doesNotMatch(p.memory,/Pool/);
  }
  assert.deepEqual(points("My two options are sharding and replication. Sharding splits the data. Replication copies it."),["sharding","replication"]);
  assert.deepEqual(points("Two options include unit testing and end-to-end testing."),["unit testing","end-to-end testing"]);
  assert.equal(plan(s,"What was your first point?").focus,"Pool connections.");
});
test("follow-ups preserve the original topic across typed and spoken turns",()=>{
  const s=conversation();
  s.answers.push({action:"answer",id:"r2",parentId:"r1",question:"Can you expand on this?",text:"Start by measuring p95.",lineCount:1});
  s.answers.push({action:"notes",id:"n",text:"This is a private note."});
  const plan2=plan(s,"How would you measure that?");
  assert.match(plan2.memory,/reduce latency/);
  assert.match(plan2.memory,/p95/);
  assert.doesNotMatch(plan2.memory,/private note/);
  assert.equal(plan2.parentId,"r2");
  assert.equal(plan(s,"And the former?").focus,"Pool connections.");
  assert.equal(plan(s,"Describe a time you resolved a hiring disagreement").memory,"");
  assert.equal(plan(s,"What is a linked list?").memory,"");
  assert.match(plan(s,"Give an example",true,s.answers[0]).memory,/Compress responses/);
});
test("a microphone reply takes priority over a suggestion and stays bounded",()=>{
  const s=conversation();
  s.lines.push({source:"mic",text:"I would move the server closer to users."});
  const p=plan(s,"Why did you choose that?");
  assert.match(p.memory,/closer to users/);
  assert.doesNotMatch(p.memory,/Compress/);
  assert.equal(p.spoken,true);
  s.lines.push({source:"mic",text:"x".repeat(10000)});
  assert.ok(plan(s,"Explain that again").memory.length<300);
  assert.equal(plan({...s,lines:[],answers:[]},"Why?").memory,"");
});
test("templates handle behavioral, coding, technical and system questions",()=>{
  assert.equal(kind("Tell me about a time you had a tight deadline",true),"star");
  assert.notEqual(kind("Tell me about a time you had a tight deadline",false),"star");
  assert.equal(kind("Implement binary search in Java"),"coding");
  assert.equal(kind("How would you design a distributed cache?"),"design");
  assert.equal(kind("Compare HTTP and HTTPS"),"technical");
  assert.equal(kind("Where are you based?"),"direct");
});
test("the three format choices work while streaming, even for plain paragraphs",()=>{
  const text="Start with a baseline. Find the slowest step. Optimize and measure again.";
  for(const done of [false,true]) {
    const show=format=>render(text,{format},esc,done);
    assert.equal(show("Bullet points").match(/<li>/g).length,3);
    assert.doesNotMatch(show("Full script"),/<li>/);
    assert.match(show("Script + bullets"),/reply-lead.*baseline.*reply-points.*<li>Find/);
  }
});
test("diagram, section and code renderers keep untrusted content inert",()=>{
  const design=render("Route events asynchronously.\nFlow: Producer -> Broker -> Worker\nFlow: Worker -> Store",{kind:"design"},esc);
  assert.equal(design.match(/class="flow-path"/g).length,2);
  assert.equal(flow("This is prose."),null);
  assert.doesNotMatch(render("Flow: <img src=x> -> <script>bad()",{kind:"design"},esc),/<img|<script/);
  const code=render("Approach: Fast scan\n```python\ndef scan(x):\n    return x < 2\n```\nComplexity: O(n)\nTest: scan(3)",{},esc);
  assert.match(code,/<pre><strong>def/);
  const raw=render("function greet(name) {\n  return '<img>';\n}\nTime complexity: O(1)",{kind:"coding"},esc);
  assert.match(raw,/<pre><strong>function/);
  assert.match(raw,/&lt;img&gt;/);
  assert.match(raw,/<\/pre>.*reply-section/s);
  assert.match(code,/&lt; 2/);
  assert.equal(code.match(/class="reply-section"/g).length,3);
  const star=render("**Situation:** A\n**Task:** B\n- Action: C\n- Result: D",{kind:"star"},esc);
  assert.equal(star.match(/class="reply-section"/g).length,4);
});
