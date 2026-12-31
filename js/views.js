import { esc, money, sum, iso, today } from './core.js';

const find = (list, id) => list.find(x => x.id === id);
const month = d => d.slice(0, 7);
const dayIn = (y, m, d) => new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate()));
const addBtn = (t, text) => `<button class="primary" data-add="${t}">${text}</button>`;
const stat = (text, v, cls = '') => `<div class="box">${text}<b class="${cls}">${money(v)}</b></div>`;
const actions = (t, id) => `<button data-edit="${t}:${id}" aria-label="Editar">✎</button> <button data-del="${t}:${id}" aria-label="Eliminar">✕</button>`;
const row = (title, sub, right, t, id) => `<div class="row"><span>${esc(title)}<small>${esc(sub)}</small></span><span>${right} ${t ? actions(t, id) : ''}</span></div>`;
const list = items => items.join('') || '<p>Aún no hay registros.</p>';
const last = (arr, col) => [...arr].sort((a, b) => b[col].localeCompare(a[col]));

// Pago exigible del último corte (considera meses sin intereses)
function statement(card, db) {
  const now = new Date(), y = now.getFullYear();
  let m = now.getMonth();
  if (iso(dayIn(y, m, card.cut_day)) > today()) m--;
  const cut = dayIn(y, m, card.cut_day);
  const billed = billedAt(db.expenses.filter(e => e.card_id === card.id), card, cut);
  const pending = Math.max(0, Math.round((billed - sum(db.card_payments.filter(p => p.card_id === card.id))) * 100) / 100);
  const due = new Date(cut); due.setDate(due.getDate() + card.due_days);
  return { card, pending, due: iso(due), cut: iso(dayIn(y, m + 1, card.cut_day)) };
}

// Lo facturado hasta un corte (mensualidades MSI incluidas)
function billedAt(expenses, card, cut) {
  return sum(expenses.filter(e => e.spent_on <= iso(cut) || e.amount < 0), e => {
    if (e.amount < 0) return +e.amount;
    const [ey, em, ed] = e.spent_on.split('-').map(Number);
    const first = em - 1 + (iso(dayIn(ey, em - 1, card.cut_day)) < iso(new Date(ey, em - 1, ed)) ? 1 : 0);
    const cuts = (cut.getFullYear() - ey) * 12 + cut.getMonth() - first + 1;
    return e.amount * Math.min(cuts, e.msi_months) / e.msi_months;
  });
}

// Qué hay que pagar antes de fin de mes (offset 0 = este mes, 1 = el próximo)
function monthPlan(db, offset) {
  const now = new Date(), y = now.getFullYear();
  const end = new Date(y, now.getMonth() + offset + 1, 0);
  const shares = {};
  const cards = db.cards.map(card => {
    let k = now.getMonth() + offset + 1, cut, due;
    do { cut = dayIn(y, k--, card.cut_day); due = new Date(cut); due.setDate(due.getDate() + card.due_days); } while (due > end);
    const spent = db.expenses.filter(e => e.card_id === card.id), paid = db.card_payments.filter(p => p.card_id === card.id);
    const amount = Math.max(0, Math.round((billedAt(spent, card, cut) - sum(paid)) * 100) / 100);
    if (amount) db.v_person_receivable.forEach(p => {
      const share = billedAt(spent.filter(e => e.person_id === p.person_id), card, cut) - sum(paid.filter(x => x.person_id === p.person_id));
      shares[p.person_id] = (shares[p.person_id] || 0) + Math.max(0, share);
    });
    return { card, amount, due: iso(due), cut: iso(cut) };
  }).filter(x => x.amount > 0).sort((a, b) => a.due.localeCompare(b.due));
  // Solo se resta la parte de cada persona que entra en este pago
  const people = db.v_person_receivable.map(p => ({ name: p.name, amount: Math.round(Math.max(0, Math.min(p.owes_me, shares[p.person_id] || 0)) * 100) / 100 })).filter(p => p.amount);
  const total = sum(cards), collect = sum(people), saved = sum(db.v_account_balance, a => a.balance);
  return { cards, people, total, collect, saved, missing: Math.round((total - collect - saved) * 100) / 100,
    others: sum(db.v_person_receivable, p => Math.max(0, p.owes_me)) - collect };
}

function payments(db) {
  return db.cards.map(c => statement(c, db)).filter(s => s.pending > 0).sort((a, b) => a.due.localeCompare(b.due)).map(s => {
    const days = Math.round((new Date(s.due) - new Date(today())) / 864e5);
    const when = days < 0 ? `Vencido hace ${-days} días` : `Vence en ${days} días (${s.due})`;
    return `<div class="row"><span>${esc(s.card.bank)} ${esc(s.card.name)}<small class="${days < 0 ? 'r' : days <= 5 ? 'y' : ''}">${when}</small></span><span>${money(s.pending)}</span></div>`;
  });
}

const movement = (e, db) => row(e.description, `${e.spent_on}, ${find(db.people, e.person_id)?.name}, ${find(db.cards, e.card_id)?.name || find(db.accounts, e.account_id)?.name}${e.msi_months > 1 ? `, ${e.msi_months} MSI` : ''}`, money(e.amount), 'expenses', e.id);

export const filters = {};
export const views = {
  inicio: ['Inicio', db => {
    const now = month(today()), debt = sum(db.v_card_summary, c => c.used), balance = sum(db.v_account_balance, a => a.balance);
    const inc = sum(db.incomes.filter(i => i.status === 'received' && month(i.received_on) === now));
    const exp = sum(db.expenses.filter(e => !e.is_opening && month(e.spent_on) === now && find(db.people, e.person_id)?.is_self));
    return `<div class="head"><span>Balance total<div class="hero">${money(balance)}</div></span>${addBtn('expenses', 'Registrar gasto')}</div>
    <div class="grid">${stat('Disponible tras deudas', balance - debt)}${stat('Ingresos del mes', inc, 'g')}${stat('Mis gastos del mes', exp)}${stat('Deuda en tarjetas', debt, 'r')}</div>
    <div class="grid" style="margin-top:14px">${[['c1','Ingresos y mis gastos'],['c2','Gastos del mes por categoría'],['c3','Evolución de la deuda'],['c4','Gasto mensual total']].map(([id, t]) => `<div class="box">${t}<canvas id="${id}"></canvas></div>`).join('')}</div>
    <h2>Próximos pagos</h2>${list(payments(db))}<h2>Movimientos recientes</h2>${list(last(db.expenses, 'spent_on').slice(0, 5).map(e => movement(e, db)))}`;
  }],
  mes: ['Este mes', db => {
    const offset = Number(filters.mes || 0), p = monthPlan(db, offset);
    return `<div class="head"><h1>¿Qué tengo que pagar?</h1><select data-filter="mes" aria-label="Mes" style="width:auto"><option value="0">Este mes</option><option value="1" ${offset ? 'selected' : ''}>Próximo mes</option></select></div>
    <div class="box">${p.missing > 0 ? 'Te falta juntar' : 'Te alcanza. Te sobran'}<b class="hero ${p.missing > 0 ? 'r' : 'g'}">${money(Math.abs(p.missing))}</b></div>
    <div class="grid" style="margin-top:14px">${stat('Pagos de tarjetas', p.total, 'r')}${stat('Menos: te deben de este pago', p.collect, 'g')}${stat('Menos: guardado en cuentas', p.saved, 'g')}</div>
    <h2>Tarjetas por pagar</h2>${list(p.cards.map(x => row(`${x.card.bank} ${x.card.name}`, `Corte ${x.cut}, límite de pago ${x.due}${x.due < today() ? ' (vencido)' : ''}`, money(x.amount))))}
    <h2>Quién te debe pagar</h2>${list(p.people.map(x => row(x.name, 'Parte de este pago', money(x.amount))))}
    ${p.others > 0.009 ? `<p>Además te deben ${money(p.others)} que no corresponde a este pago y no se restó.</p>` : ''}
    <h2>Lo que tienes guardado</h2>${list(db.v_account_balance.map(a => row(a.name, '', money(a.balance))))}`;
  }],
  tarjetas: ['Tarjetas', db => `<div class="head"><h1>Tarjetas</h1>${addBtn('cards', 'Agregar tarjeta')}</div><div class="grid">${list(db.v_card_summary.map(c =>
    `<button class="card" data-card="${c.id}" style="background:linear-gradient(135deg,${esc(c.color)},#151827)"><span>${esc(c.bank)}<br>${esc(c.name)}</span><span>•••• ${esc(c.last4 || '····')}</span><span>Usado ${money(c.used)} de ${money(c.credit_limit)}<span class="bar" style="display:block"><i style="width:${Math.max(0, Math.min(c.utilization, 100))}%"></i></span></span></button>`))}</div>
    <div id="detail">${(() => { const c = find(db.v_card_summary, filters.selected); if (!c) return ''; const s = statement(c, db);
      return `<div class="head"><h2>${esc(c.name)}</h2><span>${actions('cards', c.id)}</span></div>
      <div class="grid">${stat('Disponible', c.available, 'g')}${stat('Saldo actual', c.used, 'r')}${stat('Pendiente del último corte', s.pending, 'y')}</div>
      <p>Utilización ${c.utilization}%. Próximo corte ${s.cut}. Fecha límite ${s.due}. Estado: ${{active:'activa',blocked:'bloqueada',cancelled:'cancelada'}[c.status]}.</p><h2>Deuda por persona</h2>
      ${list(db.v_card_person_balance.filter(b => b.card_id === c.id).map(b => row(find(db.people, b.person_id)?.name, '', money(b.balance))))}`; })()}</div>`],
  gastos: ['Gastos', db => {
    const f = filters, sel = (k, text, items) => `<select data-filter="${k}" aria-label="${text}"><option value="">${text}</option>${items.map(x => `<option value="${x.id}" ${f[k] === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`;
    const date = (k, text) => `<input type="date" data-filter="${k}" aria-label="${text}" title="${text}" value="${f[k] || ''}">`;
    const items = last(db.expenses, 'spent_on').filter(e => (!f.from || e.spent_on >= f.from) && (!f.to || e.spent_on <= f.to) &&
      ['category_id','card_id','person_id'].every(k => !f[k] || e[k] === f[k]));
    return `<div class="head"><h1>Gastos</h1>${addBtn('expenses', 'Registrar gasto')}</div><div class="filters">${date('from','Desde')}${date('to','Hasta')}${sel('category_id','Categoría',db.categories)}${sel('card_id','Tarjeta',db.cards)}${sel('person_id','Persona',db.people)}</div>
    <p>Total: ${money(sum(items))}</p>${list(items.map(e => movement(e, db)))}`;
  }],
  ingresos: ['Ingresos', db => {
    const months = {};
    db.incomes.filter(i => i.status === 'received').forEach(i => (months[month(i.received_on)] ||= []).push(i));
    return `<div class="head"><h1>Ingresos</h1>${addBtn('incomes', 'Registrar ingreso')}</div><div class="grid">${Object.keys(months).sort().reverse().slice(0, 3).map(m => stat(m, sum(months[m]), 'g')).join('')}</div>
    ${list(last(db.incomes, 'received_on').map(i => row(i.source, `${i.received_on}${i.status === 'scheduled' ? ', programado' : ''}`, money(i.amount), 'incomes', i.id)))}`;
  }],
  deudas: ['Deudas', db => `<div class="head"><h1>Deudas</h1><span>${addBtn('card_payments', 'Pagar tarjeta')} ${addBtn('reimbursements', 'Me pagaron')}</span></div>
    <div class="grid">${stat('Debo a bancos', sum(db.v_card_summary, c => c.used), 'r')}${stat('Me deben', sum(db.v_person_receivable, p => Math.max(0, p.owes_me)), 'g')}</div>
    <div class="head"><h2>Montos por persona y tarjeta</h2><button data-adjust=":">Ajustar monto</button></div>
    ${list(db.v_card_person_balance.map(b => row(find(db.people, b.person_id)?.name, find(db.cards, b.card_id)?.name, `${money(b.balance)} <button data-adjust="${b.card_id}:${b.person_id}">Modificar</button>`)))}
    <h2>Por persona</h2>${list(db.v_person_receivable.map(p => row(p.name, p.owes_me < 0 ? 'Saldo a su favor' : 'Te debe', `${money(Math.abs(p.owes_me))} <button data-owe="${p.person_id}">Modificar</button>`)))}
    <h2>Pagos pendientes</h2>${list(payments(db))}
    <h2>Pagos a tarjetas</h2>${list(last(db.card_payments, 'paid_on').map(p => row(find(db.cards, p.card_id)?.name, `${p.paid_on}, parte de ${find(db.people, p.person_id)?.name}`, money(p.amount), 'card_payments', p.id)))}
    <h2>Reembolsos</h2>${list(last(db.reimbursements, 'received_on').map(r => row(find(db.people, r.person_id)?.name, r.received_on, money(r.amount), 'reimbursements', r.id)))}`],
  calendario: ['Calendario', db => {
    const events = [...db.cards.filter(c => c.status !== 'cancelled').flatMap(c => { const s = statement(c, db);
        return [[s.cut, `Corte ${c.name}`, ''], ...(s.pending ? [[s.due, `Pagar ${c.name}`, money(s.pending)]] : [])]; }),
      ...db.incomes.filter(i => i.status === 'scheduled').map(i => [i.received_on, `Ingreso: ${i.source}`, money(i.amount)])].map(([d, t, v]) => row(t, d, v)).map((h, i) => h);
    const dated = events.map(h => [h.match(/<small>([^<]*)/)[1], h]);
    db.recurring.forEach(r => dated.push([r.next_date, row(`${r.kind === 'income' ? 'Ingreso' : 'Gasto'} recurrente: ${r.description}`, r.next_date, money(r.amount), 'recurring', r.id)]));
    return `<div class="head"><h1>Calendario</h1>${addBtn('recurring', 'Agregar recurrente')}</div>${list(dated.sort((a, b) => a[0].localeCompare(b[0])).map(x => x[1]))}`;
  }],
  ajustes: ['Ajustes', db => `<h1>Ajustes</h1>${[['accounts','Cuentas',db.v_account_balance],['transfers','Traspasos',db.transfers],['people','Personas',db.people],['categories','Categorías',db.categories]].map(([t, title, rows]) =>
    `<div class="head"><h2>${title}</h2>${addBtn(t, 'Agregar')}</div>${list(rows.map(x => row(x.name || `${find(db.accounts, x.from_account_id)?.name} a ${find(db.accounts, x.to_account_id)?.name}`, x.moved_on || '', 'balance' in x ? money(x.balance) : x.amount ? money(x.amount) : '', t, x.id)))}`).join('')}`],
};

let charts = [];
export function drawCharts(db) {
  charts.forEach(c => c.destroy()); charts = [];
  if (!document.querySelector('#c1')) return;
  Chart.defaults.color = '#969ab8';
  const now = new Date(), months = [...Array(6)].map((_, i) => month(iso(new Date(now.getFullYear(), now.getMonth() - 5 + i, 1))));
  const real = db.expenses.filter(e => !e.is_opening), mine = real.filter(e => find(db.people, e.person_id)?.is_self);
  const by = (arr, col, m) => sum(arr.filter(x => month(x[col]) === m));
  const make = (id, type, labels, datasets) => charts.push(new Chart(document.querySelector(id), { type, data: { labels, datasets } }));
  make('#c1', 'bar', months, [{ label: 'Ingresos', backgroundColor: '#2ee6a6', data: months.map(m => by(db.incomes.filter(i => i.status === 'received'), 'received_on', m)) },
    { label: 'Mis gastos', backgroundColor: '#ff6b81', data: months.map(m => by(mine, 'spent_on', m)) }]);
  const cats = db.categories.map(c => [c, sum(real.filter(e => e.category_id === c.id && month(e.spent_on) === months[5]))]).filter(x => x[1]);
  make('#c2', 'doughnut', cats.map(x => x[0].name), [{ data: cats.map(x => x[1]), backgroundColor: ['#7c5cff','#2ee6a6','#ff6b81','#ffc857','#4cc9f0','#f72585','#90be6d','#f8961e','#8b8fa8'] }]);
  const upTo = (arr, col, m) => sum(arr.filter(x => month(x[col]) <= m));
  make('#c3', 'line', months, [{ label: 'Deuda', borderColor: '#7c5cff', data: months.map(m => upTo(db.expenses.filter(e => e.card_id), 'spent_on', m) - upTo(db.card_payments, 'paid_on', m)) }]);
  make('#c4', 'line', months, [{ label: 'Gastos', borderColor: '#ffc857', data: months.map(m => by(real, 'spent_on', m)) }]);
}
