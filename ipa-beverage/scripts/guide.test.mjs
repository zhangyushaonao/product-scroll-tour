import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,mkdirSync,writeFileSync,rmSync,readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const script = fileURLToPath(new URL('./guide.mjs',import.meta.url));
const template = new URL('../assets/site/site.json',import.meta.url);
const ids = ['poster','story','mouthfeel','flavor','lineup','pairing'];
const fixture = test => {
  const root=mkdtempSync(join(tmpdir(),'bev-guide-'));
  test.after(()=>rmSync(root,{recursive:true,force:true}));
  mkdirSync(join(root,'direction')); mkdirSync(join(root,'media'));
  const files = JSON.parse(readFileSync(template,'utf8')).assets;
  // Use actual packaged photos for the fixture. Appended fixture data differentiates versions only.
  const points = Object.values(files).map(a=>readFileSync(new URL('../assets/site/public/'+a.file,import.meta.url)));
  function photo(i) {
    const name='media/fixture-'+i+'.webp';
    writeFileSync(join(root,name),Buffer.concat([points[i%points.length],Buffer.from('fixture'+i)]));
    return name;
  }
  const put=(s,o)=>writeFileSync(join(root,'direction',s+'.json'),JSON.stringify(o));
  const brief={style:'ipa-print',product:'概念用示例',productMode:'concept',identitySource:'包装简报',
    packaging:{shape:'细长玻璃瓶',label:'窄白标配深色字'},
    artDirection:{light:'左上窗光',palette:'浅底琥珀',material:'石面玻璃'},
    stations:ids.map(id=>({id,message:'本关主张',asset:'待选',source:'mixed',placement:'中轴及留白',hold:'1.5s'}))};
  put('brief',brief);
  put('samples',{samples:{hero:photo(1),pour:photo(2),pairing:photo(3)},notes:'三联构图自检'});
  put('boards',{stations:ids.map((id,i)=>({id,desktop:photo(4+i)})),motionPlan:'中轴与两个实际落位'});
  const evidence='report.txt';writeFileSync(join(root,evidence),'browser evidence fixture');
  put('motion',{files:[evidence],notes:'原型验收'});
  put('handoff',{files:[evidence],notes:'已做浏览器和构建复核'});
  function run(ok,...args) {
    const r=spawnSync(process.execPath,[script,root,...args],{encoding:'utf8'});
    assert.equal(r.status,ok?0:1,args.join(' ')+'\n'+r.stdout+r.stderr);
    return ok ? JSON.parse(r.stdout) : r.stderr;
  }
  return {root,run,put,brief};
};

test('默认流程阻止出图、三处必须用户确认、允许技术自检、回退使下游失效',t=>{
  const {root,run,put,brief}=fixture(t);
  assert.equal(run(true,'init').mode,'checkpoint');
  assert.match(run(false,'check','samples'),/brief.*用户/);
  assert.match(run(false,'approve','brief','user','模拟确认'),/present/);
  run(true,'present','brief');
  assert.match(run(false,'approve','brief','agent','模拟自检'),/用户明确/);
  run(true,'approve','brief','user','[测试] 开工清单通过');
  run(true,'check','samples');
  assert.match(run(false,'check','boards'),/samples.*用户/);
  run(true,'present','samples');
  run(true,'approve','samples','user','[测试] 样片通过');
  run(true,'present','boards');
  run(true,'approve','boards','user','[测试] 静帧通过');
  for (const s of ['motion','handoff']) {run(true,'present',s);run(true,'approve',s,'agent','[测试] 自检通过');}
  assert.equal(run(true,'status').next.state,'complete');
  run(true,'revise','boards');assert.equal(run(true,'status').next.stage,'boards');
  assert.match(run(false,'check','motion'),/boards/);
  const sample=join(root,'media','fixture-1.webp');
  writeFileSync(sample,Buffer.concat([readFileSync(sample),Buffer.from('revision')]));
  assert.equal(run(true,'status').next.stage,'samples');
  assert.equal(run(true,'status').next.state,'revise');
  put('brief',{...brief,artDirection:{...brief.artDirection,light:'改为右侧窗光'}});
  assert.equal(run(true,'status').next.stage,'brief');
  assert.match(run(false,'check','samples'),/版本/);
});
test('逐步模式五关需要用户；全自动仅在明确授权时工作，仍不许跳关',t=>{
  const one=fixture(t);
  one.run(true,'init','step-by-step');
  for (const n of ['brief','samples','boards','motion','handoff']){
    one.run(true,'present',n);assert.match(one.run(false,'approve',n,'agent','自检'),/用户明确/);
    one.run(true,'approve',n,'user','[测试] 用户通过');
  }
  const two=fixture(t);
  assert.match(two.run(false,'init','auto'),/用户授权/);
  two.run(true,'init','auto','[测试] 用户明确要求全自动');
  assert.match(two.run(false,'check','boards'),/brief/);
  for (const n of ['brief','samples','boards','motion','handoff']){
    two.run(true,'present',n);two.run(true,'approve',n,'agent','[测试] 自检通过');
  }
  assert.equal(two.run(true,'status').next.state,'complete');
});
test('真实包装资料、证据相对路径和无重复图片要校验',t=>{
  const {run,put,brief}=fixture(t);
  run(true,'init');
  put('brief',{...brief,style:'unknown-style'});
  assert.match(run(false,'present','brief'),/请选择内置风格/);
  put('brief',{...brief,packaging:undefined});
  assert.match(run(false,'present','brief'),/概念包装简报/);
  put('brief',{...brief,productMode:'real'});
  assert.match(run(false,'present','brief'),/identityFile/);
  put('brief',{...brief,productMode:'real',identityFile:'../borrowed.webp'});
  assert.match(run(false,'present','brief'),/相对/);
  put('brief',{...brief,productMode:'real',identityFile:'media/fixture-1.webp'});
  run(true,'present','brief');run(true,'approve','brief','user','[测试] 实物图与拍摄单确认');
  put('samples',{samples:{hero:'media/fixture-1.webp',pour:'media/fixture-1.webp',pairing:'media/fixture-3.webp'},notes:'重复'});
  assert.match(run(false,'present','samples'),/独立文件/);
});

test('已批准的三种外部风格都可选择，但不能凭选择跳过包装和开工确认',t=>{
  for (const style of ['daylight-editorial','fruit-colorblock','golden-table']) {
    const {run,put,brief}=fixture(t);
    run(true,'init');
    put('brief',{...brief,style,packaging:undefined});
    assert.match(run(false,'present','brief'),/概念包装简报/);
    put('brief',{...brief,style});
    run(true,'present','brief');
    assert.match(run(false,'check','samples'),/需要用户确认/);
    run(true,'approve','brief','user','[测试] 主体和风格一并确认');
    run(true,'check','samples');
  }
});
