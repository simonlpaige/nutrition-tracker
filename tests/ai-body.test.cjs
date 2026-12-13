const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('../app/src/main/assets/core.js');
const R=require('../app/src/main/assets/ai-core.js');
const B=require('../app/src/main/assets/body-core.js');
const estimate=()=>({schema:'daily-rhythm.recipe.v1',name:'Fixture recipe',yieldServings:4,portion:'1/4 batch',perServing:{calories:400,protein:20,carbs:50,fat:10,fiber:8,sugar:null,sodium:null},confidence:'low',assumptions:['Fixture only'],sources:['No lookup; test fixture']});
const meal=(id,day)=>({id,at:day+'T18:00:00Z',day,offsetMinutes:300,notes:'PRIVATE MEAL NOTE',name:'Fixture meal',category:'Dinner',portion:'1 bowl',servings:1,calories:400,protein:20,carbs:50,fat:10,fiber:8,sugar:null,sodium:null});
const base=()=>({id:'event-1',at:'2026-09-20T17:00:00Z',day:'2026-09-20',offsetMinutes:300,notes:'PRIVATE BODY NOTE'});
const vape=()=>({...base(),hits:2,puffSeconds:3,sessionMinutes:5,product:'Fixture product',thcPercent:70,cbdPercent:1,purpose:'Unspecified',effect:null});
test('original journal migrates without losing meals, goals or timestamps',()=>{const old={version:1,meals:[meal('a','2026-09-20')],stools:[],noBowel:[],goals:{calories:2400,protein:null,fiber:null}};const out=C.validate(old);assert.equal(Date.parse(out.meals[0].at),Date.parse(old.meals[0].at));assert.equal(out.goals.calories,2400);assert.deepEqual(out.body,B.normalize());assert.equal(out.ai.recipes.length,0);});
test('recipe parser rejects wrong yields and invalid numeric nutrition',()=>{assert.throws(()=>R.parseEstimate(JSON.stringify(estimate()),3),/different recipe yield/);for(const bad of ['400',-4,null,Infinity]){const x=estimate();x.perServing.calories=bad;assert.throws(()=>R.estimate(x));}assert.equal(R.parseEstimate('```json\n'+JSON.stringify(estimate())+'\n```',4).perServing.fiber,8);});
test('recipe prompt records whole-batch yield and requests all seven nutrients',()=>{const p=R.recipePrompt({description:'Test ingredients and method',yieldServings:5,portion:'one bowl'});assert.match(p,/5 equal portions/);assert.match(p,/PER ONE PORTION/);assert.match(p,/fiber/);assert.match(p,/sodium/);});
test('estimated meal repeats preserve provenance and multiply portions once',()=>{const m={...meal('a','2026-09-20'),estimate:estimate(),servings:2};let s=C.upsert(C.empty(),'meals',m);s=C.upsert(s,'meals',{...s.meals[0],id:'b',servings:0.5});const out=C.validate(JSON.parse(JSON.stringify(s)));assert.equal(C.totals(out,'2026-09-20').fiber,20);assert.equal(out.meals[1].estimate.confidence,'low');});
test('one meal can be a complete day; unconfirmed food is not inferred complete',()=>{const s=C.empty();s.meals=[meal('a','2026-09-20')];s.ai.context['2026-09-20']={foodComplete:true,stress:null};let r=R.buildReview(s,{},'2026-09-20',14);assert.equal(r.coverage.completeFoodDays,1);assert.equal(r.rows.at(-1).mealCount,1);assert.match(R.reviewPrompt(r),/one meal a day/);s.ai.context['2026-09-20'].foodComplete=false;r=R.buildReview(s,{},'2026-09-20',14);assert.equal(r.coverage.completeFoodDays,0);});
test('unknown nutrients and absent health remain null, not zero',()=>{const s=C.empty();s.meals=[meal('a','2026-09-20')];s.meals[0].fiber=null;const r=R.buildReview(s,{'2026-09-20':{sleep:{status:'permission',value:8}}},'2026-09-20',14);assert.equal(r.rows.at(-1).loggedNutrition.fiber,null);assert.equal(r.rows.at(-1).health.sleep.value,null);assert.equal(r.rows[0].bowelCount,null);assert.equal(r.rows[0].vapeHits,null);});
test('explicit no-event check-ins distinguish zero from missing',()=>{const s=C.empty();s.noBowel=['2026-09-20'];s.ai.context['2026-09-20']={foodComplete:false,stress:null,vapeComplete:true,orgasmComplete:true};const r=R.buildReview(s,{},'2026-09-20',14);assert.equal(r.rows.at(-1).vapeHits,0);assert.equal(r.rows.at(-1).orgasmCount,0);assert.equal(r.rows.at(-1).bowelCount,0);assert.equal(r.rows[0].orgasmCount,null);});
test('review retains event time and provenance but excludes private notes',()=>{const s=C.empty();s.meals=[meal('a','2026-09-20')];s.body.vapes=[B.event('vapes',vape())];const r=R.buildReview(s,{},'2026-09-20',14);assert.equal(r.events.vapes[0].offsetMinutes,300);assert.equal(r.events.vapes[0].at,'2026-09-20T17:00:00.000Z');assert.doesNotMatch(JSON.stringify(r),/PRIVATE/);assert.match(r.conventions.vape,/not a measured/);assert.match(r.conventions.stress,/never entered manually/);});
test('vape hits are whole counts and label percentages cannot exceed 100',()=>{assert.throws(()=>B.event('vapes',{...vape(),hits:1.5}));assert.throws(()=>B.event('vapes',{...vape(),hits:null}));assert.throws(()=>B.event('vapes',{...vape(),thcPercent:90,cbdPercent:20}));assert.equal(B.event('vapes',{...vape(),thcPercent:null,cbdPercent:null}).hits,2);});
test('orgasm events and mood snapshots validate independently',()=>{const o=B.event('orgasms',{...base(),count:1,context:'Solo',durationMinutes:null,pleasure:8,pain:0});assert.equal(o.count,1);assert.throws(()=>B.event('orgasms',{...o,count:0}));const m={...base(),mood:null,energy:null,anxiety:null,focus:null,stress:null,context:'Bedtime'};assert.throws(()=>B.event('moods',m));assert.equal(B.event('moods',{...m,mood:0}).mood,0);});
test('body log, bowel detail and AI extras survive full backup roundtrip',()=>{const s=C.empty();s.body.vapes=[B.event('vapes',vape())];s.ai.recipes=[{id:'recipe-1',description:'Fixture description',estimate:estimate()}];s.ai.reviews=[{day:'2026-09-20',end:'2026-09-19',days:14,body:'A saved fixture review with <script>literal text</script>'}];s.ai.context['2026-09-20']={foodComplete:true,stress:null,vapeComplete:true,orgasmComplete:false};const v=C.validate(s);assert.deepEqual(C.validate(JSON.parse(JSON.stringify(v))),v);assert.match(C.csv(v),/vapes/);assert.match(C.csv(v),/daily check-in/);});
test('correlation suppresses tiny or constant samples, handles positive and negative pairs',()=>{assert.equal(R.pearson([[1,2]]).r,null);assert.equal(R.pearson(Array.from({length:12},()=>[1,4])).r,null);assert.equal(R.pearson(Array.from({length:12},(_,i)=>[i,2*i])).r,1);assert.equal(R.pearson(Array.from({length:12},(_,i)=>[i,-i])).r,-1);});
test('lagged comparisons only use complete exposure days and real paired outcomes',()=>{const s=C.empty();for(let i=0;i<14;i++){const d=R.offset('2026-09-07',i);s.meals.push({...meal('m'+i,d),fiber:i+1});s.ai.context[d]={foodComplete:true,stress:null};s.noBowel.push(d);}let r=R.buildReview(s,{},'2026-09-20',14);assert.equal(r.signals[0].n,13);assert.equal(r.signals[0].r,null);s.ai.context['2026-09-08'].foodComplete=false;r=R.buildReview(s,{},'2026-09-20',14);assert.equal(r.signals[0].n,12);});
test('review cadence respects selected interval and disabled nudges',()=>{const ai=R.defaults();assert.equal(ai.reviewEveryDays,7);ai.reviewEveryDays=14;ai.lastReviewDay='2026-09-01';assert.equal(R.reviewDue(ai,'2026-09-14'),false);assert.equal(R.reviewDue(ai,'2026-09-15'),true);ai.reviewEveryDays=0;assert.equal(R.reviewDue(ai,'2026-12-01'),false);});

test('caffeine migration preserves existing body records',()=>{const old={vapes:[B.event('vapes',vape())],orgasms:[],moods:[]};const result=B.normalize(old);assert.equal(result.vapes.length,1);assert.deepEqual(result.caffeine,[]);});
test('caffeine dose is nullable and unknown never becomes zero',()=>{const s=C.empty();s.body.caffeine=[B.event('caffeine',{...base(),mg:null,source:'Coffee',amount:'1 cup',basis:'Estimate'})];s.ai.context['2026-09-20']={foodComplete:false,stress:null,caffeineComplete:true};const r=R.buildReview(C.validate(s),{},'2026-09-20',14);assert.equal(r.rows.at(-1).caffeineMg,null);assert.equal(r.events.caffeine[0].basis,'Unknown');assert.doesNotMatch(JSON.stringify(r),/PRIVATE BODY NOTE/);s.body.caffeine=[];assert.equal(R.buildReview(s,{},'2026-09-20',14).rows.at(-1).caffeineMg,0);});
test('caffeine dose sums once, survives backup and exports',()=>{const s=C.empty();s.body.caffeine=[B.event('caffeine',{...base(),mg:85,source:'Test label',amount:'1 serving',basis:'Label'})];const out=C.validate(JSON.parse(JSON.stringify(s)));assert.equal(out.body.caffeine[0].mg,85);assert.equal(R.buildReview(out,{},'2026-09-20',14).rows.at(-1).caffeineMg,85);assert.match(C.csv(out),/caffeine/);assert.throws(()=>B.event('caffeine',{...base(),mg:-1,source:'Coffee',amount:'',basis:'Estimate'}));});

test('optional tracker choices survive saves, filter CSV and preserve hidden records',()=>{
 const state=C.empty();
 state.body.vapes=[B.event('vapes',vape())];
 state.ai.context[base().day]={foodComplete:true,stress:null,vapeComplete:true};
 state.trackers=C.trackerSettings({orgasms:{enabled:true,label:'  Personal  '}});
 const saved=C.validate(state);
 assert.equal(saved.trackers.orgasms.label,'Personal');
 assert.equal(saved.trackers.vapes.enabled,false);
 assert.equal(C.visibleBody(saved,saved.trackers).vapes,undefined);
 assert.doesNotMatch(C.csv(C.selectedJournal(saved,saved.trackers)),/vape|Fixture product/i);
 saved.trackers.vapes.enabled=true;
 assert.equal(C.visibleBody(saved,saved.trackers).vapes[0].hits,2);
 assert.equal(saved.ai.context[base().day].vapeComplete,true);
});
test('review sharing excludes each unchecked category and earlier prose',()=>{
 const state=C.empty();
 state.body.vapes=[B.event('vapes',vape())];
 state.body.orgasms=[{...base(),id:'private-event',count:2}];
 state.body.moods=[{...base(),id:"m1",context:"Before vape",mood:4},{...base(),id:"m2",context:"After orgasm",mood:7}];
 state.ai.reviews=[{body:'Earlier private details',end:base().day,days:14}];
 for(const vapes of [true,false])for(const orgasms of [true,false]){
  const prefs={vapes:{enabled:vapes},orgasms:{enabled:orgasms}};
  const report=R.buildReview(C.selectedJournal(state,prefs),{},base().day,14);
  R.filterOptional(report,prefs);
  const prompt=R.reviewPrompt(report);
  assert.equal(/vape|Fixture product|cannabis/i.test(prompt),vapes);
  assert.equal(/orgasm|private-event/i.test(prompt),orgasms);
  assert.equal(prompt.includes('Earlier private details'),vapes&&orgasms);
 }
});
