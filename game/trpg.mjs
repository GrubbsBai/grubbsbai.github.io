import {twinLakes} from './trpg-scenario.mjs';

const traits=['体魄','机敏','意志'];
const profiles={
  scout:{title:'斥候',values:[1,3,0],gear:'绳索、油灯'},
  guard:{title:'护卫',values:[3,0,1],gear:'木盾、短棍'},
  scholar:{title:'学者',values:[0,1,3],gear:'笔记、放大镜'}
};
const diceSizes=[4,6,8,10,12,20,100];
const text=(input,size)=>typeof input==='string'?input.trim().slice(0,size):'';
const die=(sides)=>Math.floor(crypto.getRandomValues(new Uint32Array(1))[0]/2**32*sides)+1;

export function trpgStart(room){
  room.table={
    scene:0,characters:room.players.map(()=>null),journal:[],sequence:0,check:null,ending:''
  };
}

export function trpgMove(room,seat,cmd,{assert,finish}){
  const {table,players}=room;
  const host=seat===0;
  const character=table.characters[seat];
  function log(kind,description){
    table.journal.push({id:++table.sequence,kind,by:players[seat].name,description});
    if(table.journal.length>200)table.journal.shift();
  }
  switch(cmd.move){
    case 'character': {
      assert(!host&&!character,'当前无法登记角色');
      const name=text(cmd.name,24);
      assert(name&&Object.hasOwn(profiles,cmd.profile),'请输入角色名并选择背景');
      table.characters[seat]={name,profile:cmd.profile};
      log('角色',name+' 加入冒险');
      break;
    }
    case 'say': {
      const message=text(cmd.text,500);
      assert(message,'请输入发言');
      log(host?'主持':'发言',message);
      break;
    }
    case 'check': {
      const {target,trait,difficulty}=cmd;
      assert(host&&!table.check,'只有主持人可以发起检定，且每次只能发起一个');
      assert(Number.isInteger(target)&&target>0&&table.characters[target]&&traits.includes(trait)&&[8,12,16].includes(difficulty),'请选择有效的角色、属性和难度');
      table.check={target,trait,difficulty};
      log('检定',table.characters[target].name+' · '+trait+' · 难度 '+difficulty);
      break;
    }
    case 'cancel-check':
      assert(host&&table.check,'只有主持人可以取消待掷检定');
      table.check=null;
      log('检定','已取消');
      break;
    case 'roll': {
      const {sides}=cmd;
      assert(diceSizes.includes(sides),'请选择有效的骰子');
      const result=die(sides);
      const check=table.check;
      if(cmd.resolve===true){
        assert(sides===20&&check?.target===seat&&character,'没有可执行的属性检定');
        const bonus=profiles[character.profile].values[traits.indexOf(check.trait)];
        const total=result+bonus;
        log('掷骰',character.name+' · '+check.trait+'：D20 '+result+' + '+bonus+' = '+total+' / '+check.difficulty+' · '+(total>=check.difficulty?'成功':'失败'));
        table.check=null;
      }else log('掷骰','D'+sides+' = '+result);
      break;
    }
    case 'scene': {
      assert(host,'只有主持人可以切换场景');
      assert(Number.isInteger(cmd.scene)&&Object.hasOwn(twinLakes.scenes,cmd.scene)&&cmd.scene!==table.scene,'请选择其他场景');
      table.scene=cmd.scene;
      table.check=null;
      log('场景',twinLakes.scenes[cmd.scene].title);
      break;
    }
    case 'finish': {
      assert(host,'只有主持人可以结团');
      const ending=text(cmd.text,1000);
      assert(ending,'请填写结局');
      table.ending=ending;
      table.check=null;
      log('结团',ending);
      finish(room,players.map(()=>0),'本团已结束');
      break;
    }
    default: throw new Error('未知跑团操作');
  }
}

export function trpgView(table,seat){
  const {title,source,credit,license,scenes}=twinLakes;
  const {guide,...scene}=scenes[table.scene];
  return {
    ...table,
    characters:table.characters.map(character=>character?{...character,...profiles[character.profile]}:null),
    scenario:{title,source,credit,license},
    publicScene:scene,
    ...(seat===0?{guide,sceneTitles:scenes.map(item=>item.title)}:{})
  };
}
