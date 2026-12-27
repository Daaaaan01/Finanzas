import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
export const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
export const $ = s => document.querySelector(s);
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
export const money = n => fmt.format(n || 0);
export const sum = (list, f = x => x.amount) => list.reduce((t, x) => t + Math.round(f(x) * 100), 0) / 100;
export const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export const today = () => iso(new Date());
export function toast(msg) {
  const t = $('#toast'); ($('#modal').open ? $('#modal') : document.body).append(t); t.textContent = msg; t.classList.add('show');
  clearTimeout(t.timer); t.timer = setTimeout(() => t.classList.remove('show'), 3500);
}
export function explain(e) {
  if (e.code === '23503') return 'No se puede borrar: tiene movimientos relacionados.';
  if (e.code === '23505') return 'Ya existe un registro con ese nombre.';
  return navigator.onLine ? e.message : 'Sin conexión. Revisa tu internet.';
}
// Trae todas las filas (Supabase limita cada respuesta)
export async function all(table) {
  const out = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from(table).select('*').range(i, i + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}
