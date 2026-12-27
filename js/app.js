import { sb, $, all, toast, explain } from './core.js';
import { openForm, openAdjust, openOwe } from './forms.js';
import { views, filters, drawCharts } from './views.js';

const tables = ['people','categories','accounts','cards','expenses','incomes','transfers','card_payments','reimbursements','recurring',
  'v_account_balance','v_card_summary','v_card_person_balance','v_person_receivable'];
let db = null;
const current = () => views[location.hash.slice(1)] ? location.hash.slice(1) : 'inicio';

function render() {
  if (!db) return;
  $('#nav').innerHTML = Object.entries(views).map(([k, [t]]) => `<a href="#${k}" class="${k === current() ? 'on' : ''}">${t}</a>`).join('') + '<button data-logout>Salir</button>';
  $('#view').innerHTML = views[current()][1](db);
  drawCharts(db);
}
async function reload() {
  try {
    const results = await Promise.all(tables.map(all));
    db = Object.fromEntries(tables.map((t, i) => [t, results[i]]));
    render();
  } catch (e) { toast(explain(e)); $('#view').innerHTML = '<p>No se pudieron cargar los datos.</p><button data-retry>Reintentar</button>'; }
}
async function start(session) {
  $('#login').hidden = !!session; $('#app').hidden = !session;
  if (!session) { db = null; $('#view').innerHTML = ''; return; }
  $('#view').textContent = 'Cargando…';
  const { error } = await sb.rpc('init_defaults', { my_name: 'Dan' });
  if (error) toast(explain(error));
  reload();
}

$('#login').onsubmit = async e => {
  e.preventDefault();
  const { data, error } = await sb.auth.signInWithPassword(Object.fromEntries(new FormData(e.target)));
  if (error) return toast('No se pudo entrar: ' + explain(error));
  e.target.reset(); start(data.session);
};
$('#app').addEventListener('click', async e => {
  const el = e.target.closest('[data-add],[data-edit],[data-del],[data-card],[data-adjust],[data-owe],[data-logout],[data-retry]');
  if (!el) return;
  const d = el.dataset;
  if ('logout' in d) { await sb.auth.signOut(); return start(null); }
  if ('retry' in d) return reload();
  if (d.add) return openForm(d.add, db, {}, reload);
  if (d.adjust) return openAdjust(db, ...d.adjust.split(':'), reload);
  if (d.owe) return openOwe(db, d.owe, reload);
  if (d.card) { filters.selected = d.card; return render(); }
  const [table, id] = (d.edit || d.del).split(':');
  if (d.edit) return openForm(table, db, db[table].find(x => x.id === id), reload);
  if (!confirm('¿Eliminar este registro? No se puede deshacer.')) return;
  const { error } = await sb.from(table).delete().eq('id', id);
  if (error) return toast(explain(error));
  toast('Eliminado'); reload();
});
$('#view').addEventListener('change', e => {
  if (!e.target.dataset.filter) return;
  filters[e.target.dataset.filter] = e.target.value; render();
});
addEventListener('hashchange', render);
const { data } = await sb.auth.getSession();
start(data.session);
