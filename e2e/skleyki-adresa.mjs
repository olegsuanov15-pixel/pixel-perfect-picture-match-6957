// Старые адреса и написания склеенных фамилий ведут 301 на основную страницу. node e2e/skleyki-adresa.mjs http://localhost:ПОРТ
const base=process.argv[2];
const pairs=[['kisievy','chshievy'],['кисиевы','chshievy'],['Кисиевы','chshievy'],['family-c19095ee-df17-4481-8805-8be7aa403c06','chshievy'],['dzhikaevy','dzhigkaevy'],['Джикаевы','dzhigkaevy'],['charaevy','tsaraevy'],['Чараевы','tsaraevy'],['family-333e056d-6e5d-4d1b-874d-49b38e11bfe0','tsaraevy'],['dzudtsovy','dzutsevy'],['Дзудтсовы','dzutsevy'],['dzhabievy','dzabievy'],['Джабиевы','dzabievy'],['family-04548042-5853-4f7c-9953-508d3928a561','dzabievy'],['chigoevy','tsgoevy'],['Чигоевы','tsgoevy'],['biazrovy','byazrovy'],['Биазровы','byazrovy'],['taugazovy','tavgazovy'],['Таугазовы','tavgazovy'],['Бæцойтæ','batsoevy'],['chshievy','chshievy'],['Чшиевы','Чшиевы']];
let bad=0;
for (const pre of ['/surname/','/family/']) for (const [from,to] of pairs){
  const r=await fetch(base+pre+encodeURIComponent(from)+'?tab=villages',{redirect:'manual'});
  const loc=decodeURIComponent(r.headers.get('location')??'');
  const ok= (from===to) ? (pre==='/surname/'? r.status===200 : true) : ([301,302,307,308].includes(r.status) && loc.includes('/surname/'+to) && loc.includes('tab=villages'));
  if(!ok){bad++;console.log('НЕТ',pre+from,r.status,loc)}
}
console.log(bad?`Не прошло: ${bad}`:'Все старые адреса ведут на основные');
