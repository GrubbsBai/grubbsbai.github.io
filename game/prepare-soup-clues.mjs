
import {writeFile} from 'node:fs/promises';
import {warmSoup,validSoupClues} from './soup.mjs';

const destination=process.argv[2];
if(!destination||!process.env.SOUP_AI_API_KEY) throw new Error('Output path and AI credentials are required');
const bank=JSON.parse(process.env.SOUP_PUZZLES_JSON??'[]');
if(!Array.isArray(bank)||!bank.length) throw new Error('Puzzle bank is empty');
let next=0;
async function prepare() {
  while(next<bank.length) {
    const index=next++;
    const puzzle=bank[index];
    if(!validSoupClues(puzzle.clues)) {
      for(let attempt=1;attempt<=3;attempt++) {
        try {
          puzzle.clues=await warmSoup({...puzzle,clues:undefined});
          if(!validSoupClues(puzzle.clues)) throw new Error('Invalid clues');
          break;
        } catch {
          if(attempt===3) throw new Error('Unable to generate clues for puzzle '+(index+1));
          await new Promise(resolve=>setTimeout(resolve,1000*attempt));
        }
      }
    }
    console.log('Puzzle '+(index+1)+' ready ('+puzzle.clues.length+' clues)');
  }
}
await Promise.all([prepare(),prepare()]);
const json=JSON.stringify(bank).replace(/[\\"$`]/g,char=>'\\'+char);
await writeFile(destination,'SOUP_PUZZLES_JSON="'+json+'"\n',{mode:0o600});

