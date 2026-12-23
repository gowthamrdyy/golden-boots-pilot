// Paste in a standalone Apps Script project. Set both forms to Verified before enabling sync.
function setupGoldenBoots() {
  const p=PropertiesService.getScriptProperties()
  if(!p.getProperty('secret')) p.setProperty('secret',Utilities.getUuid()+Utilities.getUuid())
  for(const role of ['teacher','coach']){
    if(p.getProperty(role))continue
    const f=FormApp.create(role==='teacher'?'Golden Boots | Academic assessment':'Golden Boots | Football assessment')
    f.setCollectEmail(true)
    for(const key of ['Session reference','Student','Session'])f.addTextItem().setTitle(key).setRequired(true)
    f.addMultipleChoiceItem().setTitle('Attendance').setChoiceValues(['Present','Late','Excused','Absent']).setRequired(true)
    f.addTextItem().setTitle('Topic or skill').setRequired(true)
    if(role==='teacher'){
      for(const key of ['Marks','Maximum marks','Understanding','Homework'])f.addTextItem().setTitle(key)
    }else{
      for(const key of ['Passing','Shooting','Dribbling','Control','Tactics','Teamwork','Discipline','Stamina'])f.addScaleItem().setBounds(1,5).setTitle(key)
      for(const key of ['Distance (m)','Time (seconds)','Finish speed (m/s)','Load minutes','Effort / 10','Goals','Assists','Observations'])f.addTextItem().setTitle(key)
    }
    f.addTextItem().setTitle('Target percent').setRequired(true)
    f.addParagraphTextItem().setTitle('Comments').setRequired(true)
    f.addParagraphTextItem().setTitle('Next steps').setRequired(true)
    p.setProperty(role,f.getId())
    console.log(f.getEditUrl())
  }
}
function doPost(e){
  const cfg=PropertiesService.getScriptProperties().getProperties()
  const input=JSON.parse(e.postData.contents)
  if(!cfg.secret||input.secret!==cfg.secret||cfg.ready!=='yes')throw Error('Setup required')
  const result={ok:true,cursor:Date.now()-10000,links:[],rows:[]}
  for(const role of ['teacher','coach']){
    const f=FormApp.openById(cfg[role])
    if(!f.collectsEmail())throw Error('Email collection disabled')
    for(const data of input.sessions.filter(s=>s.role===role)){
      const response=f.createResponse(),items=f.getItems()
      ;[data.key,data.student,data.session].forEach((v,i)=>response.withItemResponse(items[i].asTextItem().createResponse(v)))
      result.links.push({key:data.key,url:response.toPrefilledUrl()})
    }
    const keys={'Session reference':'key','Attendance':'attendance','Topic or skill':'topic','Marks':'marks','Maximum marks':'max','Understanding':'understanding','Homework':'homework','Observations':'observations','Comments':'comments','Next steps':'next','Target percent':'target'}
    for(const r of f.getResponses(new Date(Number(input.cursor)||0))){
      const row={email:r.getRespondentEmail(),at:r.getTimestamp().getTime(),role}
      for(const item of r.getItemResponses()){
        const title=item.getItem().getTitle()
        row[keys[title]||title]=String(item.getResponse())
      }
      result.rows.push(row)
    }
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON)
}
