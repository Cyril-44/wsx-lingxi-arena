import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Battle} from '../../shared/battle';
import {CAST} from '../../shared/powers';
import {spectatorFocus} from '../src/render/spectate';

test('阵亡跟随最近队友，保持或点击切换，全灭不看敌方，复活回本人', () => {
  const game = new Battle(0,1,undefined,CAST,{mode:'gift',size:4,map:9,seed:2027});
  const [me,a,b,c] = game.fighters.filter(f => f.team === game.me.team);
  me.dead = true;
  b.x = me.x;
  b.y = me.y;
  assert.equal(spectatorFocus(game), b);
  b.x += 800;
  assert.equal(spectatorFocus(game,b), b);
  assert.equal(spectatorFocus(game,b,true), c);
  assert.equal(spectatorFocus(game,c,true), a);
  c.dead = true;
  assert.equal(spectatorFocus(game,c), a);
  a.dead = b.dead = true;
  assert.equal(spectatorFocus(game,a), me);
  game.revive(me);
  assert.equal(spectatorFocus(game,b), me);
});
