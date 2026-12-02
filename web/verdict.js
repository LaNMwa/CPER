/* uHunt read-only exact submission lookup. No credential or source-code transport. */
(function(root){
  'use strict';
  const BASE='https://uhunt.onlinejudge.org/api/';
  const verdicts={10:'Submission Error',15:"Can't be judged",20:'In Queue',30:'Compile Error',35:'Restricted Function',40:'Runtime Error',45:'Output Limit Exceeded',50:'Time Limit Exceeded',60:'Memory Limit Exceeded',70:'Wrong Answer',80:'Presentation Error',90:'Accepted'};
  const positive=n=>Number.isSafeInteger(n)&&n>0;
  const validId=s=>typeof s==='string'&&/^[1-9]\d{0,15}$/.test(s)&&positive(Number(s));
  async function lookup({uid,number,sid,fetcher=globalThis.fetch,signal}){
    if(![uid,number,sid].every(positive))throw Error('無效的帳號、題號或 Submission ID');
    async function get(path){
      const response=await fetcher(BASE+path,{credentials:'omit',cache:'no-store',redirect:'error',signal});
      if(!response.ok)throw Error('uHunt HTTP '+response.status);
      return response.json();
    }
    // Resolve UVa number to internal problem ID before validating the submission.
    const p=await get('p/num/'+number);
    if(!p||!positive(p.pid)||p.num!==number)throw Error('uHunt 題目格式或題號不符');
    const data=await get(`subs-pids/${uid}/${p.pid}/${sid-1}`);
    if(!data||typeof data!=='object'||Array.isArray(data)||!Object.hasOwn(data,String(uid))||!Array.isArray(data[String(uid)]))throw Error('uHunt 使用者資料格式不符');
    const matches=data[String(uid)].filter(x=>Array.isArray(x)&&x[0]===sid);
    if(!matches.length)return {state:'not_found'};
    if(matches.length!==1)throw Error('uHunt 回傳重複 Submission ID');
    const a=matches[0];
    if(a[1]!==p.pid||!Number.isSafeInteger(a[2])||!Number.isFinite(a[3])||a[3]<0||!positive(a[4]))throw Error('uHunt 評測資料不符');
    const known=Object.hasOwn(verdicts,a[2]);
    return {state:!known?'unknown':a[2]===20?'pending':'final',sid,uid,number,verdict:a[2],label:verdicts[a[2]]||'Unknown verdict',runtime:a[3],at:a[4]*1000};
  }
  const api={lookup,validId};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.CPER_VERDICT=api;
})(globalThis);
