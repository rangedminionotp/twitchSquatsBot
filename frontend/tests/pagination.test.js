import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pageNumbers, pageSize} from '../src/console/shared/pagination/pagination.js';
import {activityQuery, activityFilters, rankingQuery, rankingFilters} from '../src/console/shared/reports/historyQuery.js';

test('page windows keep the ends, neighbours and one ellipsis per gap',()=>{
  assert.deepEqual(pageNumbers(1,2),[1,2]);
  assert.deepEqual(pageNumbers(3,18),[1,2,3,4,5,null,18]);
  assert.deepEqual(pageNumbers(10,18),[1,null,9,10,11,null,18]);
  assert.deepEqual(pageNumbers(18,18),[1,null,14,15,16,17,18]);
  for (let last=1; last<=50; last++) {
    for (let page=1; page<=last; page++) {
      const pages = pageNumbers(page,last);
      assert.ok(pages.length<=7 && pages.includes(page));
      assert.equal(pages[0],1);
      assert.equal(pages.at(-1),last);
    }
  }
});

test('both lists use the same one-based page query and reject invalid offsets',()=>{
  assert.equal(pageSize,25);
  for (const [read,write] of [[query=>activityFilters(query,[['bits']]),activityQuery],[rankingFilters,rankingQuery]]) {
    const query = '?viewer=Cat&event=bits&year=2026&type=rescuers&page=18';
    const selected = read(query);
    assert.equal(selected.offset,425);
    assert.deepEqual(read(write(selected)),selected);
    assert.equal(new URLSearchParams(write({...selected,offset:0})).has('page'),false);
    for (const page of ['0','-1','2.5','1e3','NaN','999999999999999999']) {
      assert.equal(read('?page='+page).offset,0);
    }
  }
});
