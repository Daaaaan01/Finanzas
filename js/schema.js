// Cada entidad define sus campos; el formulario se genera solo.
// [columna, etiqueta, tipo, opciones, opcional]
const opts = o => Object.entries(o);
const amount = ['amount','Cantidad (MXN)','money'];
const date = col => [col,'Fecha','date'];
const notes = ['notes','Notas','text',null,true];
export const entities = {
  expenses: { title: 'gasto', fields: [['description','Descripción','text'], amount, date('spent_on'),
    ['category_id','Categoría','ref','categories',true], ['method','Tarjeta o cuenta','method'], ['person_id','Responsable','ref','people'],
    ['msi_months','Meses sin intereses (1 = contado)','int'], ['is_opening','¿Deuda anterior a la app?','bool'], notes] },
  incomes: { title: 'ingreso', fields: [['source','Fuente','text'], amount, date('received_on'), ['account_id','Cuenta','ref','accounts'],
    ['type','Tipo','list',opts({salary:'Salario',extraordinary:'Extraordinario',side_job:'Trabajo adicional',transfer:'Transferencia recibida',other:'Otro'})],
    ['status','Estado','list',opts({received:'Recibido',scheduled:'Programado'})], notes] },
  cards: { title: 'tarjeta', fields: [['bank','Banco','text'], ['name','Nombre de la tarjeta','text'], ['last4','Últimos 4 dígitos','text',null,true],
    ['credit_limit','Límite','money'], ['cut_day','Día de corte (1-31)','int'], ['due_days','Días para pagar tras el corte','int'],
    ['color','Color','color'], ['status','Estado','list',opts({active:'Activa',blocked:'Bloqueada',cancelled:'Cancelada'})]] },
  card_payments: { title: 'pago de tarjeta', fields: [['card_id','Tarjeta','ref','cards'], ['person_id','¿Qué parte cubre?','ref','people'],
    ['account_id','Sale de (vacío: la persona pagó al banco)','ref','accounts',true], amount, date('paid_on'), notes] },
  reimbursements: { title: 'reembolso', fields: [['person_id','Quién te paga','ref','people'], ['account_id','Cuenta donde entra','ref','accounts'], amount, date('received_on'), notes] },
  accounts: { title: 'cuenta', fields: [['name','Nombre','text'], ['type','Tipo','list',opts({debit:'Débito',cash:'Efectivo',savings:'Ahorro'})], ['opening_balance','Saldo inicial','signed']] },
  transfers: { title: 'traspaso', fields: [['from_account_id','De','ref','accounts'], ['to_account_id','A','ref','accounts'], amount, date('moved_on')] },
  people: { title: 'persona', fields: [['name','Nombre','text']] },
  categories: { title: 'categoría', fields: [['name','Nombre','text'], ['color','Color','color']] },
  recurring: { title: 'recurrente', fields: [['description','Descripción','text'], ['kind','Tipo','list',opts({expense:'Gasto',income:'Ingreso'})], amount,
    ['frequency','Frecuencia','list',opts({weekly:'Semanal',biweekly:'Quincenal',monthly:'Mensual',yearly:'Anual'})], ['next_date','Próxima fecha','date']] },
};
