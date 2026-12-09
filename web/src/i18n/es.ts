// DRAFT, pending review by a native speaker.
// Neutral Latin American Spanish that reads naturally to Mexican speakers, formal
// "usted", short labels. "Crinkl" is never translated. Must have exactly en's keys.
import type { MessageKey } from './en';

export const es = {
  'nav.label': 'Principal',
  'nav.tabsLabel': 'Pestañas principales',
  'nav.brand': 'Inicio de Crinkl',
  'nav.home': 'Inicio',
  'nav.clients': 'Clientes',
  'nav.receipts': 'Recibos',
  'nav.statements': 'Estados de cuenta',
  'nav.reconcile': 'Conciliar',
  'nav.reports': 'Reportes',
  'nav.exports': 'Exportar',
  'nav.settings': 'Configuración',
  'nav.help': 'Ayuda y licencias',
  'nav.more': 'Más',
  'nav.add': 'Agregar',
  'nav.addReceipts': 'Agregar recibos',

  'search.label': 'Buscar',
  'search.placeholder': 'Buscar recibos, proveedores, clientes',
  'search.soonButton': 'Buscar (próximamente)',

  'switcher.all': 'Todos los clientes',
  'switcher.client': 'Cliente',
  'switcher.current': 'Cliente: {name}',
  'switcher.choose': 'Elija un cliente',
  'switcher.loading': 'Cargando…',
  'switcher.error': 'No se pudieron cargar los clientes.',
  'switcher.empty': 'Todavía no hay clientes.',
  'switcher.find': 'Buscar un cliente',
  'switcher.findPlaceholder': 'Escriba el nombre de un cliente',
  'switcher.recent': 'Recientes',
  'switcher.allGroup': 'Clientes',
  'switcher.noMatch': 'Ningún cliente coincide.',
  'switcher.results': 'Resultados: {count}',

  'topbar.help': 'Ayuda',

  'account.label': 'Cuenta',
  'account.signOut': 'Cerrar sesión',

  'lang.label': 'Idioma',
  'lang.en': 'English',
  'lang.es': 'Español',

  'soon.pill': 'Pronto',
  'soon.badge': 'Próximamente',
  'soon.computer': 'Funciona mejor en una computadora.',
  'soon.steps': 'Cómo funcionará',
  'soon.goToExports': 'Ir a exportar',
  'soon.noReceipt': 'Sin recibo todavía',

  'soon.statements.title': 'Estados de cuenta',
  'soon.statements.headline': 'Estados de cuenta y recibos, emparejados para usted',
  'soon.statements.promise':
    'Suba el estado de cuenta bancario o de tarjeta de un cliente. Crinkl lee cada cargo y lo empareja con el recibo que ya tiene, para que solo busque lo que falta.',
  'soon.statements.step1.title': 'Suba un estado de cuenta',
  'soon.statements.step1.body': 'Un PDF del banco o de la tarjeta del cliente. Se lee en este dispositivo, igual que los recibos.',
  'soon.statements.step2.title': 'Revise los emparejamientos',
  'soon.statements.step2.body': 'Cada cargo muestra su recibo, o un aviso claro cuando falta.',
  'soon.statements.step3.title': 'Exporte para la declaración',
  'soon.statements.step3.body': 'Un archivo con cada cargo y su recibo, listo para preparar los impuestos.',
  'soon.statements.meantime':
    'Mientras tanto, exporte los recibos de un cliente como hoja de cálculo o archivo anual.',

  'soon.reconcile.title': 'Conciliar',
  'soon.reconcile.headline': 'Cierre cada mes sin nada pendiente',
  'soon.reconcile.promise':
    'Compare el estado de cuenta de un cliente con los recibos que Crinkl emparejó. Vea qué está resuelto y qué aún necesita recibo, y luego marque el mes como terminado.',
  'soon.reconcile.step1.title': 'Elija un cliente y un mes',
  'soon.reconcile.step1.body': 'Seleccione el periodo del estado de cuenta que quiere cerrar.',
  'soon.reconcile.step2.title': 'Revise lo que no coincide',
  'soon.reconcile.step2.body': 'Los cargos sin recibo y los recibos sin cargo aparecen lado a lado.',
  'soon.reconcile.step3.title': 'Marque el mes como terminado',
  'soon.reconcile.step3.body': 'Todos en el despacho pueden ver qué meses están terminados.',
  'soon.reconcile.meantime':
    'Mientras tanto, exporte los recibos confirmados de un cliente para revisarlos contra su estado de cuenta.',

  'soon.reports.title': 'Reportes',
  'soon.reports.headline': 'Vea en qué se gastó el dinero',
  'soon.reports.promise':
    'Totales de cada cliente por proveedor, forma de pago y mes, listos para compartir con el cliente o usar al preparar los impuestos.',
  'soon.reports.step1.title': 'Elija un cliente y un periodo',
  'soon.reports.step1.body': 'Un mes, un trimestre o todo el año fiscal.',
  'soon.reports.step2.title': 'Vea los totales',
  'soon.reports.step2.body': 'Gastos agrupados por proveedor, forma de pago y mes.',
  'soon.reports.step3.title': 'Descargue el reporte',
  'soon.reports.step3.body': 'Un archivo para compartir con el cliente o guardar con la declaración.',
  'soon.reports.meantime':
    'Mientras tanto, descargue un CSV con los recibos de un cliente y súmelos en una hoja de cálculo.',

  'settings.title': 'Configuración',
  'settings.languageHint': 'Se guarda en este dispositivo.',
  'settings.account': 'Cuenta',
  'settings.changePassword': 'Cambiar contraseña',
  'settings.firm': 'Despacho y personal',
  'settings.firmSoon': 'Aquí podrá agregar personal y administrar los datos de su despacho.',

  'more.title': 'Más',
} satisfies Record<MessageKey, string>;
