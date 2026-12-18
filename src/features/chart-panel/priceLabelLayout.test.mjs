import assert from 'node:assert/strict';
import test from 'node:test';
import { placeDrawingLabels } from './priceLabelLayout.ts';

test('nearby horizontal prices keep distinct captions and steer clear of position captions', () => {
  const anchors = [
    {id:'above', y:98},
    {id:'below', y:101},
    {id:'near', y:102},
    {id:'offscreen', y:-10},
  ];
  const position = [{ top:89, bottom:111 }, { top:112, bottom:134 }];
  const result = placeDrawingLabels(anchors, 250, position);
  assert.equal(result.size, 3);
  const centers = [...result.values()].sort((a,b)=>a-b);
  for (let i=0;i<centers.length;i++) {
    const y = centers[i];
    assert.ok(y >= 11 && y <= 239);
    assert.ok(position.every(band => y+10 <= band.top || y-10 >= band.bottom));
    if (i) assert.ok(y-centers[i-1] >= 20);
  }
});

test('crowded panes omit captions that cannot fit and keep clear price lines aligned', () => {
  assert.equal(placeDrawingLabels(Array.from({length:10}, (_,i)=>({id:String(i),y:20})),35,[]).size,1);
  assert.equal(placeDrawingLabels([{id:'single',y:120}],240,[]).get('single'),120);
});
