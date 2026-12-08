const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),XLSX=require('../vendor/xlsx.full.min.js'),S=require('../lib/shared.cjs');
test('team workbook preview, payments, DC readings and shared validation',async()=>{
 const ids=['accountMessage','teamTabs','accountPreview','saveAccounts','accountPreviewInfo','accountHead','accountRows','accountTotals','accountFile','cancelAccounts'];
 const els=Object.fromEntries(ids.map(id=>[id,{innerHTML:'',textContent:'',value:'',hidden:false}]));
 let notify;const state=S.initial();
 const ctx={XLSX,console,SharedDashboard:{onChange(fn){notify=fn},async mutate(action,payload){S.mutate(state,'10077218',{action,...payload});notify({staff:'10077218',crp:state.crp});}},document:{getElementById:id=>els[id]}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('crp-accounts.js','utf8'),ctx);notify({staff:'10077218',crp:state.crp});
 const wb=XLSX.utils.book_new();
 for(const team of ['TEAM 1','TEAM 2'])XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Operations title'],['Account Number','Account Name','Total Outstanding','Total Paid','Total Unpaid','Meter No','Remark'],['2100000001','Test account',100,0,120,'M001','DC']]),team);
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Totals']]),'SUMMARY');
 await els.accountFile.onchange({target:{files:[{name:'teams.xlsx',size:100,arrayBuffer:async()=>XLSX.write(wb,{type:'buffer',bookType:'xlsx'})}],value:''}});
 assert.equal(els.accountPreview.hidden,false);assert.match(els.accountPreviewInfo.textContent,/2 accounts across 2 teams/);assert.equal(state.crp.accounts,undefined);
 await els.saveAccounts.onclick(); // The click handler launches the asynchronous save.
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(state.crp.accounts.length,2);assert.equal(state.crp.accounts[0].unpaid,120);
 const input={dataset:{field:'paid'},value:'120',closest:()=>({dataset:{account:state.crp.accounts[0].id}})};
 els.accountRows.onchange({target:{closest:()=>input}});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(state.crp.accounts[0].unpaid,0);
 const button={dataset:{remark:'RC'},disabled:false,closest:()=>({dataset:{account:state.crp.accounts[0].id}})};
 els.accountRows.onclick({target:{closest:()=>button}});await new Promise(resolve=>setImmediate(resolve));assert.equal(state.crp.accounts[0].remark,'RC');
 const invalid=structuredClone(state.crp.accounts);invalid[1].remark='RC';assert.throws(()=>S.mutate(state,'10077218',{action:'crp-accounts',accounts:invalid,expectedVersion:state.crp.version}),/Full payment/);
 S.mutate(state,'10077218',{action:'crp-upsert',row:{day:S.today(),collection:10,recovery:5},expectedVersion:state.crp.version});assert.equal(state.crp.accounts.length,2);
 assert.throws(()=>S.mutate(state,'10077218',{action:'crp-accounts',accounts:state.crp.accounts,expectedVersion:0}),/another device/);
});
