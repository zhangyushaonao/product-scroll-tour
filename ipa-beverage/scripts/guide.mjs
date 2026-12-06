import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync, renameSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const stages = ['brief', 'samples', 'boards', 'motion', 'handoff'];
const ids = ['poster','story','mouthfeel','flavor','lineup','pairing'];
const modes = ['checkpoint','step-by-step','auto'];
const stateName = 'tour-guide.json';
const menus = JSON.parse(readFileSync(new URL('../references/styles/presets.json', import.meta.url),'utf8'));
const text = x => typeof x === 'string' && !!x.trim();
const ensure = (x, m) => { if (!x) throw Error(m); };
const json = b => JSON.parse(b.toString('utf8'));
export const hasGuide = root => existsSync(resolve(root,stateName));

function local(root, relative) {
  ensure(text(relative) && !relative.startsWith('/') && !relative.includes('\\') &&
    relative.split('/').every(s => s && s !== '.' && s !== '..'), '使用项目下的相对文件路径');
  const base = realpathSync(root);
  const target = realpathSync(resolve(base,relative));
  ensure(target.startsWith(base + sep), '不能引用项目边界外的文件');
  const stat = statSync(target);
  ensure(stat.isFile() && stat.size > 0 && stat.size <= 100 * 1024 * 1024, '证据应为非空本地文件且不超过 100 MB');
  return readFileSync(target);
}
const stageFile = s => 'direction/' + s + '.json';
const digest = b => createHash('sha256').update(b).digest('hex');
function picture(data, ref) {
  const ext = /\.(png|webp|jpe?g)$/i.exec(ref)?.[1].toLowerCase();
  return ext === 'png' ? data.subarray(0,8).toString('hex') === '89504e470d0a1a0a'
    : ext === 'webp' ? data.toString('ascii',0,4) === 'RIFF' && data.toString('ascii',8,12) === 'WEBP'
    : (ext === 'jpg' || ext === 'jpeg') && data.subarray(0,3).toString('hex') === 'ffd8ff';
}
function evidence(root, stage) {
  const raw = local(root,stageFile(stage));
  const data = json(raw);
  ensure(data && typeof data === 'object' && !Array.isArray(data), '关卡记录必须是 JSON 对象');
  ensure(data.files === undefined || Array.isArray(data.files), 'files 应为本地文件路径数组');
  const fileRefs = new Set(data.files ?? []);
  const pictures = [];
  const fields = (row, keys, context) => keys.forEach(key =>
    ensure(text(row?.[key]), context + ' 缺少 ' + key));
  const checkOrder = () => ensure(Array.isArray(data.stations) && data.stations.length === ids.length &&
    data.stations.every((row,i) => row?.id === ids[i]), '六站必须齐全并保持原顺序');
  if (stage === 'brief') {
    fields(data,['product','productMode','identitySource','style'],'开工');
    const preset = menus.presets.find(p => p.id === data.style);
    ensure(preset,'请选择内置风格；自定义时选最接近的一套并描述自定义差异');
    ensure(['real','concept'].includes(data.productMode),'标明是真实商品还是概念');
    if (data.productMode === 'real') {
      ensure(text(data.identityFile),'真实商品需记录用户上传或有权使用的主包装实物图路径 identityFile');
      pictures.push(data.identityFile);
    } else {
      fields(data.packaging,['shape','label'],'概念包装简报');
    }
    fields(data.artDirection,['light','palette','material'],'美术方案');
    checkOrder();
    data.stations.forEach(s => {
      fields(s,['message','asset','source','placement','hold'],s.id);
      ensure(['uploaded','generate','existing','mixed'].includes(s.source), s.id + ': 标明素材获取方式');
    });
  } else if (stage === 'samples') {
    fields(data,['notes'],'三联');
    const keys = ['hero','pour','pairing'];
    fields(data.samples,keys,'三联');
    pictures.push(...keys.map(k=>data.samples[k]));
  } else if (stage === 'boards') {
    checkOrder();
    fields(data,['motionPlan'],'动线草案');
    data.stations.forEach(s => { fields(s,['desktop'],s.id); pictures.push(s.desktop); });
  } else {
    fields(data,['notes'],stage);
    ensure(fileRefs.size > 0,'需附本地验收证据');
  }
  ensure(new Set(pictures).size === pictures.length,'素材样片或各站截图应使用独立文件');
  pictures.forEach(p => fileRefs.add(p));
  const hashes = [...fileRefs].sort().map(ref => [ref,digest(local(root,ref))]);
  const imageHashes = new Set();
  pictures.forEach(ref => {
    const data = local(root,ref);
    ensure(picture(data,ref),ref + ': 不是可识别图片');
    const hash = digest(data);
    ensure(!imageHashes.has(hash),'不能用相同图像冒充不同样片或视口');
    imageHashes.add(hash);
  });
  const style = stage === 'brief' ? menus.presets.find(row => row.id === data.style) : null;
  return digest(JSON.stringify([digest(raw),hashes,style]));
}

function readState(root) {
  ensure(hasGuide(root),'引导还未启用；先运行 init');
  const s = json(local(root,stateName));
  ensure(s.version === 1 && modes.includes(s.mode) && s.records && typeof s.records === 'object','引导状态格式不正确');
  if (s.mode === 'auto') ensure(text(s.authorization),'全自动必须有用户明确授权记录');
  return s;
}

function save(root, s) {
  const tmp = resolve(root,stateName + '.' + process.pid + '.tmp');
  writeFileSync(tmp, JSON.stringify(s,null,2) + '\n',{flag:'wx'});
  renameSync(tmp,resolve(root,stateName));
}

const needsUser = (mode,stage) => mode === 'step-by-step' || (mode === 'checkpoint' && stages.indexOf(stage) < 3);
function statusOf(root, s, stage) {
  const row = s.records[stage];
  if (!row) return { stage, state:'prepare',needsUser:needsUser(s.mode,stage) };
  let fingerprint;
  try { fingerprint = evidence(root,stage); }
  catch (e) { return {stage,state:'revise',reason:e.message,needsUser:needsUser(s.mode,stage)}; }
  if (row.fingerprint !== fingerprint) return {stage,state:'revise',reason:'此前展示版本已变化',needsUser:needsUser(s.mode,stage)};
  const expectedPrevious = stages.slice(0,stages.indexOf(stage)).map(k=>s.records[k]?.receipt);
  if (JSON.stringify(row.previous) !== JSON.stringify(expectedPrevious))
    return {stage,state:'revise',reason:'上游批次已变化',needsUser:needsUser(s.mode,stage)};
  const rule = needsUser(s.mode,stage);
  const approved = ['user','agent'].includes(row.approvedBy) && text(row.approvalNote) && text(row.receipt) && (!rule || row.approvedBy === 'user');
  return {stage,state:approved ? 'approved' : 'await-approval',needsUser:rule};
}

export function assertThrough(root, target) {
  ensure(stages.includes(target),'无效关卡: ' + target);
  const s = readState(root);
  for (const stage of stages.slice(0,stages.indexOf(target)+1)) {
    const r = statusOf(root,s,stage);
    ensure(r.state === 'approved', '「' + stage + '」未通过或版本已变更' + (r.reason ? '：' + r.reason : '；需要' + (r.needsUser ? '用户确认' : '验收记录')));
  }
}

function run([dir, action, stage, by, ...notes]) {
  ensure(text(dir) && text(action),'用法：node guide.mjs <项目> <init|status|check|present|approve|revise>');
  const root = realpathSync(dir);
  if (action === 'init') {
    const mode = stage ?? 'checkpoint';
    const authorization = [by,...notes].filter(Boolean).join(' ');
    ensure(modes.includes(mode),'模式必须是 checkpoint / step-by-step / auto');
    ensure(mode !== 'auto' || text(authorization),'全自动需要明确的用户授权记录');
    ensure(!hasGuide(root),'已启用引导；用 status 查看，不能覆盖已有台账');
    const s = {version:1,mode,authorization:mode === 'auto' ? authorization : null,records:{}};
    writeFileSync(resolve(root,stateName),JSON.stringify(s,null,2)+'\n',{flag:'wx'});
    return {mode,next:'brief'};
  }
  const s = readState(root);
  if (action === 'status') {
    const next = stages.map(stage => statusOf(root,s,stage)).find(x=>x.state !== 'approved');
    return {mode:s.mode,next:next ?? {state:'complete'}};
  }
  ensure(stages.includes(stage),'关卡顺序：' + stages.join(' → '));
  const before = stages.slice(0,stages.indexOf(stage));
  const after = stages.slice(stages.indexOf(stage)+1);
  if (action === 'revise') {
    [stage,...after].forEach(k=>delete s.records[k]);save(root,s);return {next:stage};
  }
  if (before.length) assertThrough(root,before.at(-1));
  if (action === 'check') return {stage,readyToStart:true};
  if (action === 'present') {
    const fingerprint = evidence(root,stage);
    const previous = before.map(k=>s.records[k].receipt);
    const current = s.records[stage];
    if (current?.fingerprint !== fingerprint || JSON.stringify(current?.previous) !== JSON.stringify(previous)) {
      after.forEach(k=>delete s.records[k]);
      s.records[stage] = {fingerprint,previous,presentedAt:new Date().toISOString()};
      save(root,s);
    }
    return statusOf(root,s,stage);
  }
  if (action === 'approve') {
    const note = notes.join(' ').trim();
    ensure(['user','agent'].includes(by) && text(note),'需要批准者 user/agent 及真实批准或自检记录');
    ensure(!needsUser(s.mode,stage) || by === 'user','该关必须由用户明确确认');
    const result = statusOf(root,s,stage);
    ensure(['await-approval','approved'].includes(result.state),'需先使用 present 展示并记录本版');
    if (result.state === 'approved') return {stage,state:'approved',alreadyApproved:true};
    const row = s.records[stage];
    Object.assign(row,{approvedBy:by,approvalNote:note,approvedAt:new Date().toISOString()});
    row.receipt = digest(JSON.stringify([stage,row.fingerprint,row.previous,row.approvedBy,row.approvalNote,row.approvedAt]));
    save(root,s);
    return {stage,state:'approved',next:after[0] ?? 'complete'};
  }
  throw Error('未知操作: ' + action);
}

const invokedDirectly = (() => {
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); }
  catch { return false; }
})();
if (invokedDirectly) {
  try { console.log(JSON.stringify(run(process.argv.slice(2)),null,2)); }
  catch (err) { console.error('引导关卡未通过：' + err.message); process.exitCode = 1; }
}
