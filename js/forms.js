import { sb, $, esc, today, toast, explain } from './core.js';
import { entities } from './schema.js';

const label = x => x.bank ? `${x.bank} ${x.name}` : x.name;
const options = (list, val) => list.map(([v, t]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(t)}</option>`).join('');

function input([col, text, type, src, optional], row, db) {
  let val = row[col];
  const req = optional ? '' : 'required';
  if (type === 'method') val = row.card_id ? 'c:' + row.card_id : row.account_id ? 'a:' + row.account_id : '';
  if (val === undefined) val = type === 'date' ? today() : col === 'msi_months' ? 1 : col === 'due_days' ? 20 : col === 'color' ? '#6c5ce7'
    : col === 'person_id' ? db.people.find(p => p.is_self)?.id : col === 'opening_balance' ? 0 : '';
  let control;
  if (type === 'bool') control = `<select name="${col}">${options([['false','No'],['true','Sí']], String(!!val))}</select>`;
  else if (['ref','list','method'].includes(type)) {
    const list = type === 'list' ? src : type === 'ref' ? db[src].map(x => [x.id, label(x)])
      : [...db.cards.map(c => ['c:' + c.id, 'Tarjeta: ' + label(c)]), ...db.accounts.map(a => ['a:' + a.id, 'Cuenta: ' + a.name])];
    control = `<select name="${col}" ${req}>${type === 'list' ? '' : '<option value=""></option>'}${options(list, val)}</select>`;
  } else {
    const t = { money: 'number" step="0.01" min="0.01', signed: 'number" step="0.01', int: 'number" step="1" min="1', date: 'date', color: 'color' }[type] || 'text';
    control = `<input name="${col}" type="${t}" value="${esc(val)}" ${req}>`;
  }
  return `<label>${text}${control}</label>`;
}

export function openForm(table, db, row = {}, done) {
  const { title, fields } = entities[table], modal = $('#modal');
  document.body.append($('#toast'));
  modal.innerHTML = `<form><h2>${row.id ? 'Editar' : 'Registrar'} ${title}</h2>${fields.map(f => input(f, row, db)).join('')}
    <button class="primary">Guardar</button> <button type="button" data-close>Cancelar</button></form>`;
  modal.querySelector('[data-close]').onclick = () => modal.close();
  modal.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    for (const k in data) if (data[k] === '') data[k] = null; else if (typeof data[k] === 'string') data[k] = data[k].trim();
    if (table === 'expenses') {
      const [kind, id] = data.method.split(':');
      data.card_id = kind === 'c' ? id : null; data.account_id = kind === 'a' ? id : null; delete data.method;
      if (!data.category_id && data.is_opening !== 'true') return toast('Elige una categoría.');
      if (!data.card_id && +data.msi_months > 1) return toast('Los meses sin intereses requieren tarjeta.');
    }
    if (table === 'card_payments' && !data.account_id && db.people.find(p => p.id === data.person_id)?.is_self)
      return toast('Elige la cuenta de donde sale tu pago.');
    const button = e.submitter; button.disabled = true;
    const q = row.id ? sb.from(table).update(data).eq('id', row.id) : sb.from(table).insert(data);
    const { error } = await q;
    button.disabled = false;
    if (error) return toast(explain(error));
    modal.close(); toast('Guardado'); done();
  };
  modal.showModal();
}

// Fija cuánto corresponde a una persona: guarda la diferencia como ajuste (queda en el historial)
export function openAdjust(db, cardId, personId, done) {
  const modal = $('#modal');
  const current = (c, p) => Number(db.v_card_person_balance.find(b => b.card_id === c && b.person_id === p)?.balance || 0);
  document.body.append($('#toast'));
  modal.innerHTML = `<form><h2>Modificar monto</h2>
    <label>Tarjeta<select name="card" required><option value=""></option>${options(db.cards.map(c => [c.id, label(c)]), cardId)}</select></label>
    <label>Persona<select name="person" required><option value=""></option>${options(db.people.map(p => [p.id, p.name]), personId)}</select></label>
    <label>Nuevo monto (MXN)<input name="amount" type="number" inputmode="decimal" step="0.01" min="0" value="${cardId ? current(cardId, personId) : ''}" required></label>
    <button class="primary">Guardar monto</button> <button type="button" data-close>Cancelar</button></form>`;
  modal.querySelector('[data-close]').onclick = () => modal.close();
  modal.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const { card, person, amount } = Object.fromEntries(new FormData(e.target));
    const diff = Math.round((amount - current(card, person)) * 100) / 100;
    if (!diff) return modal.close();
    e.submitter.disabled = true;
    const { error } = await sb.from('expenses').insert({ description: 'Ajuste de saldo', amount: diff,
      spent_on: today(), card_id: card, person_id: person, is_opening: true });
    e.submitter.disabled = false;
    if (error) return toast(explain(error));
    modal.close(); toast('Monto actualizado'); done();
  };
  modal.showModal();
}

// Corrige cuánto te debe una persona, sin tocar tarjetas ni cuentas
export function openOwe(db, personId, done) {
  const modal = $('#modal');
  const p = db.v_person_receivable.find(x => x.person_id === personId);
  const current = Number(p.owes_me);
  const previous = Number(db.people.find(x => x.id === personId).adjustment || 0);
  document.body.append($('#toast'));
  modal.innerHTML = `<form><h2>¿Cuánto te debe ${esc(p.name)}?</h2>
    <label>Monto (MXN). Usa negativo si tiene saldo a su favor<input name="amount" type="number" step="0.01" value="${current}" required></label>
    <button class="primary">Guardar monto</button> <button type="button" data-close>Cancelar</button></form>`;
  modal.querySelector('[data-close]').onclick = () => modal.close();
  modal.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const amount = Number(new FormData(e.target).get('amount'));
    const adjustment = Math.round((previous + amount - current) * 100) / 100;
    e.submitter.disabled = true;
    const { error } = await sb.from('people').update({ adjustment }).eq('id', personId);
    e.submitter.disabled = false;
    if (error) return toast(explain(error));
    modal.close(); toast('Monto actualizado'); done();
  };
  modal.showModal();
}
