const SIZE=15;
const DIRECTIONS=[[1,0],[0,1],[1,1],[1,-1]];
const inside=(x,y)=>x>=0&&x<SIZE&&y>=0&&y<SIZE;

export function gomokuStart(room) {
  const black=(room.hand-1)%2;
  room.table={black,turn:black,board:Array(SIZE*SIZE).fill(null),moves:0,last:null,line:[]};
}

export function gomokuMove(room,seat,cmd,{assert,finish}) {
  const table=room.table;
  const {x,y}=cmd;
  assert(cmd.kind==='place'&&table.turn===seat,'请等待你的回合');
  assert(Number.isInteger(x)&&Number.isInteger(y)&&inside(x,y),'落子位置无效');
  const index=y*SIZE+x;
  assert(table.board[index]===null,'这个位置已有棋子');
  table.board[index]=seat;
  table.moves++;
  table.last=index;
  for(const [dx,dy] of DIRECTIONS) {
    const line=[index];
    for(const sign of [-1,1]) {
      let nx=x+sign*dx,ny=y+sign*dy;
      while(inside(nx,ny)&&table.board[ny*SIZE+nx]===seat) {
        line.push(ny*SIZE+nx);
        nx+=sign*dx;ny+=sign*dy;
      }
    }
    if(room.settings.rule==='exact-five'?line.length===5:line.length>=5) {
      table.line=line;
      finish(room,seat===0?[1,0]:[0,1],room.players[seat].name+' 获胜');
      return;
    }
  }
  if(table.moves===SIZE*SIZE) finish(room,[0,0],'棋盘已满，和棋');
  else table.turn=1-seat;
}

export function gomokuView(table) {return table;}
