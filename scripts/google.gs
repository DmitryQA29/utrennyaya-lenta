/**
 * «Утренняя лента» без Mac: бесплатный скрипт в Google.
 * Ставит посты в очередь Buffer (и отменяет их), добавляет встречи в Календарь, шлёт утреннее напоминание.
 * Настройка (Настройки проекта → Свойства скрипта): BOT_TOKEN, CHAT_ID, BUFFER_KEY. В коде секретов нет.
 */
const APP_URL = 'https://dmitryqa29.github.io/utrennyaya-lenta/';
const TZ = 'Europe/Minsk';
const CHANNEL_ID = '6b1c77d65ead0a865d9dfe0f';
const prop = k => PropertiesService.getScriptProperties().getProperty(k);

/** Запустить один раз вручную. */
function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('morning').timeBased().everyDays(1).atHour(9).inTimezone(TZ).create();
  CalendarApp.getDefaultCalendar().getName();
  morning();
}

function morning() {
  const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + prop('BOT_TOKEN') + '/sendMessage', {
    method: 'post', contentType: 'application/json',
    payload: JSON.stringify({
      chat_id: prop('CHAT_ID'), text: 'Доброе утро, Дима. Посты на сегодня ждут в ленте.',
      reply_markup: { inline_keyboard: [[{ text: 'Открыть ленту', web_app: { url: APP_URL } }]] }
    })
  });
  console.log(res.getResponseCode());
}

/** Запросы из приложения. Принимаются только с подписью Telegram и только от CHAT_ID. */
function doPost(e) {
  const out = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  try {
    const q = JSON.parse(e.postData.contents);
    if (!isOwner(q.initData)) return out({ ok: false, error: 'нет доступа' });
    if (q.action === 'schedule') return out(schedule(q));
    if (q.action === 'cancel') return out(cancel(q));
    if (q.action !== 'event') return out({ ok: false, error: 'неизвестное действие' });
    if (!/^\d{4}-\d\d-\d\d$/.test(q.date) || !/^\d\d:\d\d$/.test(q.time)) return out({ ok: false, error: 'неверная дата' });
    const title = String(q.title).slice(0, 80);
    const start = Utilities.parseDate(q.date + ' ' + q.time, TZ, 'yyyy-MM-dd HH:mm');
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const cal = CalendarApp.getDefaultCalendar();
    const ev = q.weekly
      ? cal.createEventSeries(title, start, end, CalendarApp.newRecurrence().addWeeklyRule())
      : cal.createEvent(title, start, end);
    ev.addPopupReminder(60);
    ev.addPopupReminder(15 * 60);
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: String(err.message || 'ошибка скрипта').slice(0, 120) });
  }
}

function buffer(query, input) {
  const res = UrlFetchApp.fetch('https://api.buffer.com', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop('BUFFER_KEY') },
    payload: JSON.stringify({ query: query, variables: { input: input } })
  });
  const body = JSON.parse(res.getContentText());
  if (body.errors) throw new Error(body.errors[0].message);
  return body.data;
}

const queued = () => JSON.parse(prop('QUEUE') || '{}');
const saveQueue = q => PropertiesService.getScriptProperties().setProperty('QUEUE', JSON.stringify(q));

/** Поставить ветку в очередь. Повторное нажатие не создаёт дубль. */
function schedule(q) {
  const parts = (q.parts || []).map(String);
  if (!parts.length || parts.some(t => !t || t.length > 500)) return { ok: false, error: 'часть пустая или длиннее 500 знаков' };
  if (!(new Date(q.dueAt).getTime() > Date.now())) return { ok: false, error: 'время уже прошло' };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const all = queued();
    Object.keys(all).forEach(k => { if (new Date(all[k].due).getTime() < Date.now()) delete all[k]; });
    const key = String(q.key);
    if (all[key]) return { ok: true, id: all[key].id };
    const r = buffer(
      'mutation($input: CreatePostInput!) { createPost(input: $input) { __typename ... on PostActionSuccess { post { id } } ... on MutationError { message } } }',
      { channelId: CHANNEL_ID, schedulingType: 'automatic', mode: 'customScheduled', dueAt: q.dueAt, text: parts[0],
        metadata: { threads: { type: 'post', thread: parts.map(t => ({ text: t })) } } }
    ).createPost;
    if (!r.post) return { ok: false, error: r.message || 'Buffer отказал' };
    all[key] = { id: r.post.id, due: q.dueAt };
    saveQueue(all);
    return { ok: true, id: r.post.id };
  } finally {
    lock.releaseLock();
  }
}

/** Отменить можно только то, что поставило это приложение и ещё не вышло. */
function cancel(q) {
  const all = queued();
  const key = Object.keys(all).find(k => all[k].id === q.id);
  if (!key) return { ok: false, error: 'этого поста нет в очереди приложения' };
  if (new Date(all[key].due).getTime() <= Date.now()) return { ok: false, error: 'пост уже должен был выйти' };
  const r = buffer('mutation($input: DeletePostInput!) { deletePost(input: $input) { __typename } }', { id: q.id }).deletePost;
  if (r.__typename !== 'DeletePostSuccess') return { ok: false, error: 'Buffer не удалил' };
  delete all[key];
  saveQueue(all);
  return { ok: true };
}

function isOwner(initData) {
  const pairs = String(initData || '').split('&').map(p => p.split('=').map(decodeURIComponent));
  const map = Object.fromEntries(pairs);
  const check = pairs.filter(p => p[0] !== 'hash').map(p => p[0] + '=' + p[1]).sort().join('\n');
  const bytes = s => Utilities.newBlob(s).getBytes();
  const secret = Utilities.computeHmacSha256Signature(bytes(prop('BOT_TOKEN')), bytes('WebAppData'));
  const hash = Utilities.computeHmacSha256Signature(bytes(check), secret)
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
  if (hash !== map.hash) return false;
  if (Date.now() / 1000 - Number(map.auth_date) > 86400) return false;
  return String(JSON.parse(map.user || '{}').id) === String(prop('CHAT_ID'));
}
