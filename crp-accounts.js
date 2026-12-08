(() => {
  const el = id => document.getElementById(id);
  const escape = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = n => Number(n).toLocaleString('en-MY', {minimumFractionDigits:2,maximumFractionDigits:2});
  const numeric = v => { if (v === '' || v == null) return 0; const s=String(v).trim().replace(/^RM\s*/i,'').replace(/,/g,''); const n=Number(s); if(!Number.isFinite(n)||n<0||n>1e9||Math.abs(n*100-Math.round(n*100))>0.0001) throw Error('Invalid number: '+v); return n; };
  const normalize = v => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g,'');
  let accounts=[], staged=null, version=0, previewVersion=0, active='', signedIn=false, saving=false;
  const columns=['No','Account Number','Account Name','ADID','Address','GPS','Total Outstanding (RM)','Total Paid (RM)','Total Unpaid (RM)','Meter No','No of Months Outstanding','Remark','DC readings'];
  const message = s => { el('accountMessage').textContent=s; };
  const sum=(rows,key)=>rows.reduce((n,r)=>n+Math.round(r[key]*100),0)/100;
  function render(){
    const rows=staged || accounts, teams=[...new Set(rows.map(r=>r.team))];
    if(!teams.includes(active)&&active!=='Summary') active=teams[0]||'Summary';
    el('teamTabs').innerHTML=[...teams,'Summary'].map(t=>`<button type="button" role="tab" aria-selected="${active===t}" data-team="${escape(t)}">${escape(t)}</button>`).join('');
    el('accountPreview').hidden=!staged;
    el('saveAccounts').disabled=saving;
    if(staged) el('accountPreviewInfo').textContent=`${staged.length} accounts across ${teams.length} teams. Preview only; save to replace existing accounts.`;
    if(active==='Summary'){
      el('accountHead').innerHTML='<tr>'+['Team','Accounts','Outstanding (RM)','Paid (RM)','Unpaid (RM)','DC','RC','Paid'].map(h=>`<th>${h}</th>`).join('')+'</tr>';
      el('accountRows').innerHTML=teams.map(t=>{const rs=rows.filter(r=>r.team===t);return `<tr><td>${escape(t)}</td><td>${rs.length}</td>${['outstanding','paid','unpaid'].map(k=>`<td>${fmt(sum(rs,k))}</td>`).join('')}${['DC','RC','Paid'].map(k=>`<td>${rs.filter(r=>r.remark===k).length}</td>`).join('')}</tr>`;}).join('')||'<tr><td colspan="8" class="empty">Import a workbook to display team accounts.</td></tr>';
    }else{
      el('accountHead').innerHTML='<tr>'+columns.map(h=>`<th>${h}</th>`).join('')+'</tr>';
      el('accountRows').innerHTML=rows.filter(r=>r.team===active).map((r,i)=>`<tr data-account="${escape(r.id)}"><td>${i+1}</td>${['account','name','adid','address','gps'].map(k=>`<td>${escape(r[k])}</td>`).join('')}<td>${fmt(r.outstanding)}</td><td><input aria-label="Total paid for ${escape(r.account)}" data-field="paid" type="number" min="0" max="1000000000" step="0.01" value="${r.paid}" ${staged||saving?'disabled':''}></td><td>${fmt(r.unpaid)}</td><td>${escape(r.meter)}</td><td>${fmt(r.months)}</td><td><div class="remark-switch" role="group" aria-label="Remark for ${escape(r.account)}">${['DC','RC','Paid'].map(k=>`<button type="button" data-remark="${k}" aria-pressed="${r.remark===k}" class="${k==='DC'?'remark-red':'remark-green'}" ${staged||saving||((k==='RC'||k==='Paid')&&r.unpaid>0)?'disabled':''}>${k}</button>`).join('')}</div>${r.unpaid>0?'<small>Full payment required for RC / Paid</small>':''}</td><td>${r.remark==='DC'?['kwh','kw','kvarh'].map(k=>`<label class="reading-field">${{kwh:'kWh',kw:'kW',kvarh:'kvarh'}[k]}<input aria-label="${k} for ${escape(r.account)}" data-field="${k}" type="number" min="0" max="1000000000" step="0.01" value="${r[k]}" ${staged||saving?'disabled':''}></label>`).join(''):'—'}</td></tr>`).join('');
    }
    const visible=active==='Summary'?rows:rows.filter(r=>r.team===active);
    el('accountTotals').textContent=`${visible.length} accounts • Outstanding RM ${fmt(sum(visible,'outstanding'))} • Paid RM ${fmt(sum(visible,'paid'))} • Unpaid RM ${fmt(sum(visible,'unpaid'))}`;
  }
  const aliases={account:['accountnumber','accountno','noakaun','nomborakaun'],name:['accountname','namaakaun','name'],adid:['adid'],address:['address','alamat'],gps:['gps','coordinates'],outstanding:['totaloutstanding','totaloutstandingrm','outstanding'],paid:['totalpaid','totalpaidrm','paid'],unpaid:['totalunpaid','totalunpaidrm','unpaid'],meter:['meterno','meternumber','nometer'],months:['noofmonthsoutstanding','monthoutstanding','monthsoutstanding'],remark:['remark','remarks','catatan'],kwh:['kwh'],kw:['kw'],kvarh:['kvarh']};
  function parseWorkbook(wb){
    const result=[];
    for(const team of wb.SheetNames){
      if(/^summary$/i.test(team.trim())) continue;
      const sheet=wb.Sheets[team]; if(!sheet['!ref']) continue;
      const range=XLSX.utils.decode_range(sheet['!ref']);
      if(range.e.r>10000||range.e.c>255) throw Error('Worksheet is too large. Maximum 5,000 accounts per import.');
      const grid=XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',raw:false});
      const header=grid.findIndex(row=>row.some(c=>aliases.account.includes(normalize(c))));
      if(header<0) throw Error(`No Account Number column found in ${team}.`);
      const headers=grid[header].map(normalize), indexes=Object.fromEntries(Object.entries(aliases).map(([k,a])=>[k,headers.findIndex(h=>a.includes(h))]));
      const seen=new Set();
      grid.slice(header+1).forEach((row,i)=>{
        const value=k=>indexes[k]<0?'':row[indexes[k]]??'';
        if(!String(value('account')).trim()) return;
        const account=String(value('account')).trim();
        if(seen.has(account)) throw Error(`Duplicate account ${account} in ${team}.`); seen.add(account);
        const r={id:JSON.stringify([team,account]),team,account};
        for(const k of ['name','adid','address','gps','meter']) r[k]=String(value(k)).trim();
        for(const k of ['outstanding','paid','months','kwh','kw','kvarh']) r[k]=numeric(value(k));
        // The supplied sheet can carry a current balance different from its original outstanding amount.
        r.unpaid=indexes.unpaid>=0&&value('unpaid')!==''?numeric(value('unpaid')):Math.max(0,Math.round((r.outstanding-r.paid)*100)/100);
        const remark=String(value('remark')).trim().toUpperCase();
        r.remark=remark==='DC'?'DC':r.unpaid===0?(remark==='RC'?'RC':remark==='PAID'?'Paid':''):'';
        result.push(r); if(result.length>5000) throw Error('A maximum of 5,000 accounts is supported.');
      });
    }
    if(!result.length) throw Error('No account rows found.'); return result;
  }
  el('accountFile').onchange=async e=>{
    const file=e.target.files[0]; if(!file||!signedIn||saving)return;
    try{
      if(file.size>5*1024*1024||!/\.(xlsx|xls|csv|tsv)$/i.test(file.name)) throw Error('Choose an Excel, CSV or TSV file up to 5 MB.');
      const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});
      staged=parseWorkbook(wb);previewVersion=version;active=staged[0].team;message('Review the imported team data below.');render();
    }catch(err){message(err.message);}finally{e.target.value='';}
  };
  async function save(rows,expectedVersion){
    saving=true;render();
    try{await SharedDashboard.mutate('crp-accounts',{accounts:rows,expectedVersion});staged=null;message('Account data saved for all staff.');return true;}
    catch(err){message(err.message);return false;}finally{saving=false;render();}
  }
  el('saveAccounts').onclick=()=>{if(staged&&signedIn&&!saving)save(staged,previewVersion);};
  el('cancelAccounts').onclick=()=>{staged=null;message('');render();};
  el('teamTabs').onclick=e=>{const b=e.target.closest('[data-team]');if(b){active=b.dataset.team;render();}};
  el('accountRows').onclick=e=>{
    const b=e.target.closest('[data-remark]');if(!b||b.disabled||staged||saving||!signedIn)return;
    const id=b.closest('[data-account]').dataset.account;
    const rows=accounts.map(r=>r.id===id?{...r,remark:r.remark===b.dataset.remark?'':b.dataset.remark}:r);
    save(rows,version);
  };
  el('accountRows').onchange=e=>{
    const input=e.target.closest('[data-field]');if(!input||staged||saving||!signedIn)return;
    try{
      const n=numeric(input.value), id=input.closest('[data-account]').dataset.account;
      const rows=accounts.map(r=>{
        if(r.id!==id)return r;
        const next={...r,[input.dataset.field]:n};
        if(input.dataset.field==='paid'){
          // Adjust the current imported balance by the payment difference.
          const balance=Math.round((r.unpaid+r.paid)*100)/100;
          next.unpaid=Math.max(0,Math.round((balance-n)*100)/100);
          if(next.unpaid>0&&['Paid','RC'].includes(next.remark))next.remark='';
        }
        return next;
      });save(rows,version);
    }catch(err){message(err.message);render();}
  };
  SharedDashboard.onChange(next=>{signedIn=!!next?.staff;accounts=next?.crp?.accounts||[];version=next?.crp?.version||0;if(!signedIn)staged=null;render();});
  render();
})();
