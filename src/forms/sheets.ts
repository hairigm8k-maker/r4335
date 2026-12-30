export function script(sheet: string, key: string) {
  const id = sheet.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]{15,})/)?.[1]
  if (!id) return ''
  return `function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  if (data.key !== '${key}' || data.spreadsheetId !== '${id}') throw Error('Denied');
  const book = SpreadsheetApp.openById('${id}');
  const lock = LockService.getScriptLock();
  lock.waitLock(6000);
  try {
    const sheet = book.getSheetByName('R4335 Forms') || book.insertSheet('R4335 Forms');
    const safe = v => /^[\\s]*[=+@-]/.test(v) ? "'" + v : v;
    const last = sheet.getLastColumn();
    const headers = last ? sheet.getRange(1,1,1,last).getDisplayValues()[0] : ['Submitted at', 'Form'];
    const row = [data.submittedAt, safe(data.title)];
    const seen = new Set(headers.slice(0, 2));
    for (const answer of data.answers) {
      let label = answer.label;
      for (let i = 2; seen.has(label); i++) label = answer.label + ' (' + i + ')';
      seen.add(label);
      if (!headers.includes(label)) headers.push(label);
      row[headers.indexOf(label)] = safe(answer.value);
    }
    const width = sheet.getMaxColumns();
    if (headers.length > width) sheet.insertColumnsAfter(width, headers.length - width);
    if (headers.length > last) sheet.getRange(1,1,1,headers.length).setValues([headers.map(safe)]);
    sheet.appendRow(headers.map((_,i) => row[i] || ''));
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return ContentService.createTextOutput('ok');
}`
}
