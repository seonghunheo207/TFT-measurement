/* PRD 부록 A + 완료 기준 자동 점검.  실행: node jobtrack/checklist.test.cjs  (Playwright 필요) */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');

const URL_ = 'http://jobtrack.test/jobtrack/';
const HTML = fs.readFileSync(path.join(__dirname, 'index.html'));
const SHOTS = process.env.SHOTS, FONT = process.env.FONT_DIR;
const tests = [];
const test = (name, fn, opt = {}) => tests.push({ name, fn, opt });

const item = (company, deadline, status = '관심', n = 0) => ({ id: company, company, position: '마케팅', deadline, status,
  createdAt: `2026-12-22T09:00:${String(n).padStart(2, '0')}+09:00`, updatedAt: '2026-12-22T09:00:00+09:00' });
const seed = (page, items, extra = {}) => page.evaluate(d => localStorage.setItem('jobtrack.data', JSON.stringify(d)),
  { schemaVersion: 1, lastBackupAt: '2026-12-22T09:00:00+09:00', items, ...extra }).then(() => page.reload());
const data = page => page.evaluate(() => JSON.parse(localStorage.getItem('jobtrack.data')));
const names = page => page.locator('.card strong').allTextContents();
const card = (page, name) => page.locator('.card', { hasText: name });
async function fill(page, c, p, d, s) {
  await page.fill('#company', c); await page.fill('#position', p); await page.fill('#deadline', d);
  if (s) await page.locator('.seg label', { hasText: new RegExp(`^${s}$`) }).click();
}
const add = async (page, ...a) => { await page.click('#add'); await fill(page, ...a); await page.click('#save'); };
const file = (name, body) => ({ name, mimeType: 'text/plain', buffer: Buffer.isBuffer(body) ? body : Buffer.from(body) });
const saved = async (page, sel) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); return fs.readFileSync(await d.path()); };

test('1. 등록 → 바로 반영, 안내, 1.5초 강조', async page => {
  await add(page, '  한빛전자 ', '마케팅', '2026-12-24');
  await page.getByText('저장했어요', { exact: true }).waitFor();
  assert.equal(await page.locator('#formDlg').isVisible(), false);
  assert.equal(await page.locator('.card.is-new').count(), 1);
  await page.clock.runFor(1600);
  assert.equal(await page.locator('.card.is-new').count(), 0);
  const d = await data(page);
  assert.equal(d.schemaVersion, 1); assert.equal(d.items[0].company, '한빛전자'); assert.equal(d.items[0].status, '관심');
  assert.match(d.items[0].createdAt, /^2026-12-22T10:00:\d\d\+09:00$/);
});
test('2. 빈 칸 → 저장 안 됨, 칸 아래 안내, 입력 유지, 고치면 사라짐', async page => {
  await page.click('#add');
  assert.equal(await page.getAttribute('#save', 'aria-disabled'), 'true');
  await page.fill('#company', '한빛전자');
  await page.click('#save', { force: true });
  assert.equal(await page.textContent('#position-msg'), '직무를 입력해 주세요');
  assert.equal(await page.textContent('#deadline-msg'), '마감일을 입력해 주세요');
  assert.equal(await page.inputValue('#company'), '한빛전자');
  assert.equal(await data(page), null);
  await page.fill('#position', '기획');
  assert.equal(await page.textContent('#position-msg'), '');
  await page.fill('#company', '가'.repeat(51));
  assert.match(await page.textContent('#company-msg'), /50자까지.*지금 51자/);
  await page.fill('#company', '가'.repeat(50)); await page.fill('#deadline', '2026-12-01');
  assert.match(await page.textContent('#deadline-msg'), /지난 날짜/);
  assert.equal(await page.getAttribute('#save', 'aria-disabled'), 'false');
  await page.click('#save');
  assert.equal((await data(page)).items.length, 1);
});
test('3. 한글 조합 중 Enter → 저장 안 됨, 연속 Enter → 1건만', async page => {
  await page.click('#add'); await fill(page, '한빛', '기획', '2026-12-25');
  const blocked = await page.evaluate(() => !document.querySelector('#position').dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })));
  assert.equal(blocked, true);
  await page.focus('#position'); await page.keyboard.press('Enter');
  await page.evaluate(() => document.querySelector('#form').requestSubmit());
  assert.equal((await data(page)).items.length, 1);
});
test('4~7. D-day 경계값·빨간 표시·정렬', async page => {
  await seed(page, [item('어제', '2026-12-21'), item('빈값', ''), item('나흘', '2026-12-26'), item('사흘B', '2026-12-25', '관심', 2),
    item('사흘A', '2026-12-25', '관심', 1), item('내일', '2026-12-23'), item('오늘', '2026-12-22'), item('그제', '2026-12-20')]);
  assert.deepEqual(await names(page), ['오늘', '내일', '사흘A', '사흘B', '나흘', '어제', '그제', '빈값']);
  assert.deepEqual(await page.locator('.dday').allTextContents(), ['D-DAY오늘 마감', 'D-1마감 임박', 'D-3마감 임박', 'D-3마감 임박', 'D-4', '마감 지남', '마감 지남', '마감일 없음']);
  assert.equal(await page.locator('.card.urgent').count(), 4);
  await card(page, '나흘').click(); await page.fill('#deadline', '2026-12-22'); await page.click('#save');
  assert.deepEqual((await names(page)).slice(0, 2), ['나흘', '오늘']);   // 같은 날이면 먼저 등록한 순
});
test('8. 연도가 바뀌는 날짜, 날짜 표기', async page => {
  await page.clock.setFixedTime(new Date('2026-12-31T23:30:00+09:00'));
  await seed(page, [item('새해', '2027-01-03')]);
  assert.match(await card(page, '새해').textContent(), /D-3.*2027년 1월 3일 \(일\)/);
});
test('자정이 지나면 켜 둔 채로 1분 안에 다시 계산', async page => {
  await page.clock.pauseAt(new Date('2026-12-22T23:59:50+09:00'));
  await seed(page, [item('한빛', '2026-12-23')]);
  assert.match(await page.locator('.dday').textContent(), /D-1/);
  await page.clock.runFor(60000);
  assert.match(await page.locator('.dday').textContent(), /D-DAY/);
});
test('9~10. 상태 탭 필터·건수·기억', async page => {
  await seed(page, [item('가', '2026-12-24', '면접'), item('나', '2026-12-25', '서류')]);
  await page.click('[data-tab=면접]');
  assert.deepEqual(await names(page), ['가']);
  assert.deepEqual(await page.locator('#tabs b').allTextContents(), ['2', '0', '1', '1', '0', '0']);
  await page.reload();
  assert.equal(await page.getAttribute('[data-tab=면접]', 'aria-pressed'), 'true');
  await card(page, '가').click(); await page.locator('.seg label', { hasText: /^합격$/ }).click(); await page.click('#save');
  await page.getByText('‘면접’ 상태인 회사가 없어요').waitFor();
  await add(page, '다', '기획', '2026-12-30');
  assert.deepEqual(await names(page), ['가', '나', '다']);   // 새 항목이 보이도록 전체 탭으로
});
test('11. 새로고침 후 유지', async page => {
  await add(page, '한빛', '기획', '2026-12-25'); await page.reload();
  assert.deepEqual(await names(page), ['한빛']);
});
test('F-04 수정·삭제·되돌리기', async page => {
  const items = [item('가', '2026-12-24'), item('나', '2026-12-24', '서류', 1), item('다', '2026-12-24', '면접', 2)];
  await seed(page, items);
  await card(page, '나').click();
  assert.equal(await page.inputValue('#company'), '나');
  await page.click('#del');
  assert.match(await page.textContent('#askTitle'), /^나를 삭제할까요\?$/);
  await page.locator('#askBtns .solid').click();
  assert.deepEqual(await names(page), ['가', '다']);
  await page.clock.runFor(4500);
  await page.getByRole('button', { name: '되돌리기' }).click();
  assert.deepEqual((await data(page)).items, items);
  assert.deepEqual(await names(page), ['가', '나', '다']);
});
test('XSS: 입력한 코드는 글자로만 보임', async page => {
  await add(page, '<img src=x onerror=alert(1)>', '<b>x</b>', '2026-12-25');
  assert.deepEqual(await names(page), ['<img src=x onerror=alert(1)>']);
  assert.equal(await page.locator('.card img, .card b b').count(), 0);
});
test('저장 실패 → 경고, 내용은 화면에 유지, 다시 저장', async page => {
  await page.evaluate(() => { window._s = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await add(page, '한빛', '기획', '2026-12-25');
  await page.locator('.banner.bad').waitFor();
  assert.deepEqual(await names(page), ['한빛']);
  assert.equal(await page.getByText('저장했어요', { exact: true }).count(), 0);
  await page.evaluate(() => { Storage.prototype.setItem = window._s; });
  await page.getByRole('button', { name: '다시 저장' }).click();
  assert.equal((await data(page)).items.length, 1);
  assert.equal(await page.locator('.banner').count(), 0);
});
test('옛 구조 변환·손상 데이터 원본 보관', async page => {
  await page.evaluate(() => localStorage.setItem('jobtrack.data', JSON.stringify([{ company: '옛', position: '직무', deadline: '2026-12-25' }])));
  await page.reload();
  assert.deepEqual(await names(page), ['옛']);
  assert.equal((await data(page)).schemaVersion, 1);
  assert.match(await page.evaluate(() => localStorage.getItem('jobtrack.data.before-convert')), /옛/);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('jobtrack.data', '{깨짐'); });
  await page.reload();
  await page.locator('.banner.bad').waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('jobtrack.data.before-convert')), '{깨짐');
});
test('F-08 백업 → 전체 삭제 → 복원 (JSON·CSV)', async page => {
  const items = [item('=합계, "따옴표"', '2026-12-24', '서류'), item("'=작은따옴표", '2026-12-25', '면접', 1), item('줄\n바꿈', '', '관심', 2)];
  await seed(page, items);
  await page.click('#openSettings');
  const json = await saved(page, '#expJson'), csv = await saved(page, '#expCsv');
  assert.deepEqual([...csv.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.ok(csv.toString().includes(`"'=합계, ""따옴표"""`));
  for (const [n, body] of [['a.json', json], ['a.csv', csv]]) {
    await page.click('#wipe', { force: true });
    assert.equal((await data(page)).items.length, 3);           // '삭제' 입력 전에는 동작 안 함
    await page.fill('#wipeWord', '삭제'); await page.click('#wipe');
    await page.getByText('아직 내용이 없어요').waitFor();
    assert.equal(await data(page), null);
    await page.click('#openSettings');
    await page.setInputFiles('#impFile', file(n, body));
    await page.getByRole('button', { name: '덮어쓰기' }).click();
    await page.locator('.card').first().waitFor();
    const by = l => [...l].sort((a, b) => a.id < b.id ? -1 : 1);
    assert.deepEqual(by((await data(page)).items), by(items));
    await page.click('#openSettings');
  }
});
test('F-08 형식 검사·합치기·한국어 엑셀(CP949)', async page => {
  await seed(page, [{ ...item('가', '2026-12-24'), updatedAt: '2026-12-22T12:00:00+09:00' }, item('나', '2026-12-25')]);
  await page.click('#openSettings');
  await page.setInputFiles('#impFile', file('x.csv', '회사명,직무,마감일,상태\n다,기획,2026-02-30,관심\n라,기획,2026-12-30,탈락'));
  await page.waitForFunction(() => document.querySelector('#impMsg').textContent);
  assert.match(await page.textContent('#impMsg'), /2번째 줄: 마감일[\s\S]*3번째 줄: 상태는/);
  await page.setInputFiles('#impFile', file('x.json', '{"a":1}'));
  await page.waitForFunction(() => /백업 파일이 아니/.test(document.querySelector('#impMsg').textContent));
  assert.equal((await data(page)).items.length, 2);
  await page.setInputFiles('#impFile', file('m.json', JSON.stringify({ schemaVersion: 1, items: [item('가', '2027-01-01'), { ...item('나', '2027-01-02'), updatedAt: '2026-12-22T13:00:00+09:00' }] })));
  await page.getByRole('button', { name: '합치기' }).click();
  await page.locator('#setDlg').waitFor({ state: 'hidden' });
  assert.deepEqual((await data(page)).items.map(x => x.deadline), ['2026-12-24', '2027-01-02']);
  // "회사명,직무,마감일,상태\r\n가,나,2026. 1. 5,서류" (CP949)
  const cp = Buffer.from('c8b8bbe7b8ed2cc1f7b9ab2cb8b6b0a8c0cf2cbbf3c5c20d0ab0a12cb3aa2c323032362e20312e20352cbcadb7f9', 'hex');
  await page.click('#openSettings'); await page.setInputFiles('#impFile', file('k.csv', cp));
  await page.getByRole('button', { name: '덮어쓰기' }).click();
  await page.locator('#setDlg').waitFor({ state: 'hidden' });
  const [k] = (await data(page)).items;
  assert.deepEqual([k.company, k.position, k.deadline, k.status], ['가', '나', '2026-01-05', '서류']);
});
test('백업 권유 배너: 7일 지나면 표시, 하루 미루기', async page => {
  await seed(page, [item('가', '2026-12-24')], { lastBackupAt: '2026-12-14T09:00:00+09:00' });
  await page.getByText('마지막 백업 후 7일이 지났어요.').waitFor();
  await page.getByRole('button', { name: '오늘은 그만' }).click();
  assert.equal(await page.locator('.banner').count(), 0);
  await page.clock.setFixedTime(new Date('2026-12-23T09:00:00+09:00')); await page.reload();
  assert.equal(await page.locator('.banner').count(), 1);
});

const good = { is_job_posting: true, competencies: ['데이터 분석', '고객 이해', '협업'], keywords: ['공모전 기획', '설문 분석', '동아리 운영'] };
const reply = (obj, stop = 'end_turn') => ({ status: 200, headers: { 'access-control-allow-origin': '*' }, json: { stop_reason: stop, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj) }] } });
async function mockAI(page, answers) {
  const seen = [];
  await page.route('https://api.anthropic.com/**', async r => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    seen.push(r.request()); const a = answers.shift();
    return a === 'offline' ? r.abort('internetdisconnected') : r.fulfill(a);
  });
  return seen;
}
const openAI = async (page, text) => { await page.click('#openAI'); await page.fill('#aiText', text); await page.fill('#apiKey', 'sk-ant-test'); await page.click('#aiRun'); };
test('12. AI 요청 중 인터넷 끊김 → 원문 유지 + 다시 시도 → 결과·수정·유지', async page => {
  const seen = await mockAI(page, ['offline', reply('깨진 답'), reply(good)]);
  await openAI(page, '공고 본문');
  await page.locator('#aiStatus').getByText('인터넷 연결').waitFor();
  assert.equal(await page.inputValue('#aiText'), '공고 본문');
  await page.getByRole('button', { name: '다시 시도' }).click();   // 형식 오류 1회 재요청 포함
  await page.getByText('AI가 만든 결과예요').waitFor();
  assert.equal(seen.length, 3);
  const body = seen[2].postDataJSON();
  assert.equal(body.output_config.format.type, 'json_schema'); assert.equal(body.messages[0].content, '공고 본문');
  assert.equal(await page.locator('#aiResult input').count(), 6);
  await page.locator('#aiResult input').first().fill('고친 역량');
  await page.reload(); await page.click('#openAI');
  assert.equal(await page.locator('#aiResult input').first().inputValue(), '고친 역량');
  assert.equal(await page.locator('#keyBox').isVisible(), false);
});
test('AI: 5,000자 제한·잘못된 키·공고 아님·형식 2회 실패', async page => {
  const seen = await mockAI(page, [{ status: 401, headers: { 'access-control-allow-origin': '*' }, json: {} },
    reply({ is_job_posting: false, competencies: [], keywords: [] }), reply('x'), reply(good, 'schema_enforcement_failed')]);
  await openAI(page, '가'.repeat(5100));
  assert.match(await page.textContent('#aiCount'), /앞부분 5,000자만/);
  await page.getByText('API 키가 맞지 않거나').waitFor();
  assert.equal(seen[0].postDataJSON().messages[0].content.length, 5000);
  assert.equal(await page.locator('#keyBox').isVisible(), true);
  await page.click('#aiRun'); await page.getByText('채용공고로 보이지 않아요').waitFor();
  await page.click('#aiRun'); await page.getByText('정해진 형식으로').waitFor();
  assert.equal(seen.length, 4);
});

for (const [w, h] of [[360, 740], [768, 1024], [1440, 900]]) {
  test(`13. ${w}px: 가로 스크롤 없음, 터치 영역 44px`, async page => {
    const check = async where => {
      const bad = await page.evaluate(() => {
        const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document;
        const out = [...root.querySelectorAll('button,input,textarea')].filter(e => e.offsetParent !== null || e.closest('.actions')).filter(e => {
          const r = e.getBoundingClientRect(); return r.width && (r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth || e.scrollWidth > e.clientWidth + 1 && e.tagName === 'BUTTON'); }).map(e => e.id || e.textContent);
        if (document.documentElement.scrollWidth > innerWidth || (root.scrollWidth ?? 0) > (root.clientWidth ?? 0)) out.push('가로 스크롤');
        return out;
      });
      assert.deepEqual(bad, [], where);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${w}-${where}.png`) });
    };
    await check('empty');
    await seed(page, [item('한빛전자', '2026-12-22', '서류'), item('새봄커머스', '2026-12-24'), item('가온모빌리티', '2026-12-25', '면접'),
      item('W'.repeat(50), '2027-01-03', '서류'), item('다온은행', '2026-12-30', '합격'), item('누리바이오', '2026-12-19', '불합격')]);
    await check('list');
    await page.click('#add'); await page.click('#save', { force: true }); await check('form'); await page.keyboard.press('Escape');
    await card(page, '한빛').click(); await check('edit');
    await page.click('#del'); await check('confirm'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await page.click('#openSettings'); await check('settings'); await page.keyboard.press('Escape');
    await mockAI(page, [reply(good)]); await openAI(page, '공고'); await page.getByText('AI가 만든 결과예요').waitFor(); await check('ai');
  }, { viewport: { width: w, height: h } });
}
test('200건에서도 0.1초 안에 반영', async page => {
  await seed(page, Array.from({ length: 200 }, (_, i) => item('회사' + i, `2027-01-${String(i % 28 + 1).padStart(2, '0')}`)));
  const ms = await page.evaluate(() => { const t = performance.now(); handleF01({ company: '새', position: 'x', deadline: '2026-12-24', status: '관심' }); render(); document.body.offsetHeight; return performance.now() - t; });
  assert.ok(ms < 100, `${ms}ms`);
  console.log(`   (${ms.toFixed(1)}ms)`);
});

(async () => {
  const browser = await chromium.launch(); let fail = 0;
  for (const { name, fn, opt } of tests) {
    const ctx = await browser.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', ...opt });
    ctx.setDefaultTimeout(5000);
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (/Content Security|integrity/i.test(m.text())) errors.push(m.text()); });
    await ctx.route('**/*', r => {
      const u = new URL(r.request().url());
      if (u.hostname === 'jobtrack.test') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: HTML });
      const f = FONT && u.pathname.split('/variable/')[1];
      return f ? r.fulfill({ path: path.join(FONT, f), headers: { 'access-control-allow-origin': '*' } }) : r.abort();
    });
    try {
      await page.clock.install({ time: new Date('2026-12-22T10:00:00+09:00') });
      await page.goto(URL_); await fn(page); assert.deepEqual(errors, []);
      console.log('✓', name);
    } catch (e) { fail++; console.log('✗', name, '\n  ', String(e.message).slice(0, 700)); }
    await ctx.close();
  }
  await browser.close();
  console.log(`\n${tests.length - fail}/${tests.length} 통과`);
  process.exit(fail ? 1 : 0);
})();
