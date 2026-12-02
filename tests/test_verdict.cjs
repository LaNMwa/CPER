const {test}=require('node:test');const assert=require('node:assert/strict');
const {lookup,validId}=require('../web/verdict.js');
const p={pid:36,num:100,title:'The 3n + 1 problem'};
const row=(sid,verdict=90,pid=36)=>[sid,pid,verdict,10,1700000000,5,1];
const input={uid:42,number:100,sid:12345};
function fetcher(data,problem=p){return async(url,opts)=>{assert.equal(opts.credentials,'omit');if(url.endsWith('/p/num/100'))return {ok:true,json:async()=>problem};assert.equal(url,'https://uhunt.onlinejudge.org/api/subs-pids/42/36/12344');return {ok:true,json:async()=>data}}}
test('exact AC not adjacent submission',async()=>{const r=await lookup({...input,fetcher:fetcher({'42':[row(12345,90),row(12346,70)]})});assert.equal(r.state,'final');assert.equal(r.label,'Accepted');assert.equal(r.sid,12345)});
test('pending and WA are distinguished',async()=>{assert.equal((await lookup({...input,fetcher:fetcher({'42':[row(12345,20)]})})).state,'pending');assert.equal((await lookup({...input,fetcher:fetcher({'42':[row(12345,70)]})})).label,'Wrong Answer')});
test('old or newer AC is never substituted',async()=>assert.equal((await lookup({...input,fetcher:fetcher({'42':[row(12344),row(12346)]})})).state,'not_found'));
test('wrong account rejected',async()=>assert.rejects(lookup({...input,fetcher:fetcher({'43':[row(12345)]})}),/使用者/));
test('wrong problem rejected',async()=>assert.rejects(lookup({...input,fetcher:fetcher({'42':[row(12345,90,37)]})}),/評測資料/));
test('mismatched problem metadata rejected',async()=>assert.rejects(lookup({...input,fetcher:fetcher({'42':[]},{pid:36,num:101})}),/題號/));
test('duplicate exact ID rejected',async()=>assert.rejects(lookup({...input,fetcher:fetcher({'42':[row(12345),row(12345)]})}),/重複/));
test('unknown verdict is not final',async()=>assert.equal((await lookup({...input,fetcher:fetcher({'42':[row(12345,99)]})})).state,'unknown'));
test('invalid IDs and HTTP failure',async()=>{for(const s of ['0','-1','1e3','9999999999999999','1/2','abc'])assert.equal(validId(s),false);assert.equal(validId('12345'),true);await assert.rejects(lookup({...input,fetcher:async()=>({ok:false,status:429})}),/429/)});
test('network failure propagates',async()=>assert.rejects(lookup({...input,fetcher:async()=>{throw Error('offline')}}),/offline/));
