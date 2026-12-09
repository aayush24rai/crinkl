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

  'landing.title': 'Crinkl: cada recibo, listo para la temporada de impuestos',
  'landing.sections': 'Secciones de la página',
  'landing.nav.how': 'Cómo funciona',
  'landing.nav.firms': 'Para despachos',
  'landing.nav.privacy': 'Privacidad',
  'landing.signIn': 'Iniciar sesión',
  'landing.contact': 'Contáctenos',
  'landing.hero.badge': 'Piloto solo por invitación',
  'landing.hero.title': 'Cada recibo, listo para la temporada de impuestos.',
  'landing.hero.lead':
    'Crinkl ayuda a los despachos contables a reunir, revisar y organizar los recibos de sus clientes. Tome una foto, confirme lo que Crinkl leyó y encuentre cualquier recibo en segundos.',
  'landing.hero.note': 'En inglés, con español en camino. Funciona en teléfonos y computadoras.',
  'landing.art.add': 'Agregar recibos',
  'landing.art.takePhoto': 'Tomar foto',
  'landing.art.library': 'Elegir de la galería',
  'landing.art.check': 'Revise lo que leímos',
  'landing.art.vendor': 'Proveedor',
  'landing.art.date': 'Fecha',
  'landing.art.total': 'Total',
  'landing.art.confirm': 'Confirmar recibo',
  'landing.art.saved': 'Guardado en {client}',
  'landing.how.eyebrow': 'Cómo funciona',
  'landing.how.title': 'Tres pasos, sin cajas de recibos.',
  'landing.how.step1.title': 'Fotografíe el recibo',
  'landing.how.step1.body':
    'Tome una foto con el teléfono o suba varios a la vez desde una computadora. También funcionan las fotos de iPhone.',
  'landing.how.step2.title': 'Revise lo que leyó Crinkl',
  'landing.how.step2.body':
    'El proveedor, la fecha, el total y la tarjeta se llenan por usted. Lo que Crinkl no tiene claro aparece resaltado.',
  'landing.how.step3.title': 'Encuéntrelo en la temporada de impuestos',
  'landing.how.step3.body': 'Cada recibo queda bajo su cliente, fácil de buscar y listo para exportar.',
  'landing.firms.eyebrow': 'Para despachos contables',
  'landing.firms.title': 'Pensado para sus clientes, no para un montón de fotos.',
  'landing.firms.lead': 'Todo su equipo trabaja en un solo lugar, con los recibos de cada cliente por separado.',
  'landing.firms.clients.title': 'Organizado por cliente',
  'landing.firms.clients.body': 'Cada cliente tiene sus propios recibos, filtros y exportaciones.',
  'landing.firms.exports.title': 'Exportaciones listas',
  'landing.firms.exports.body':
    'Una hoja de cálculo con los recibos confirmados de cualquier cliente, o un archivo anual completo con todas las fotos.',
  'landing.firms.spanish.title': 'Español en camino',
  'landing.firms.spanish.body':
    'Los menús ya cambian a español y las pantallas se están traduciendo una por una. Cada navegador recuerda su idioma, y los datos son los mismos en cualquier idioma.',
  'landing.firms.locked.title': 'Confirmado significa bloqueado',
  'landing.firms.locked.body':
    'Una vez confirmado, un recibo no puede cambiar sin que se note, y cada edición queda registrada.',
  'landing.privacy.eyebrow': 'Privacidad y seguridad',
  'landing.privacy.title': 'Los datos de sus clientes siguen siendo de sus clientes.',
  'landing.privacy.device.title': 'Se lee en su dispositivo',
  'landing.privacy.device.body':
    'El texto de cada recibo se lee en su navegador. Ningún servicio de IA ve los recibos de sus clientes.',
  'landing.privacy.mfa.title': 'Inicio de sesión en dos pasos',
  'landing.privacy.mfa.body': 'Cada cuenta usa una contraseña y un código de una app de autenticación.',
  'landing.privacy.firm.title': 'Solo su despacho',
  'landing.privacy.firm.body': 'Los recibos se guardan de forma privada. Otros despachos nunca pueden ver a sus clientes.',
  'landing.privacy.location.title': 'Sin datos de ubicación',
  'landing.privacy.location.body': 'Los datos de ubicación ocultos se eliminan de cada foto antes de guardarla.',
  'landing.soon.title': 'Estados de cuenta, conciliados con los recibos.',
  'landing.soon.body':
    'Suba un estado de cuenta bancario o de tarjeta y Crinkl empareja cada cargo con su recibo, para que solo busque los que faltan.',
  'landing.soon.questions': '¿Preguntas sobre el proyecto?',
  'landing.footer.copyright': '© 2026 Crinkl',
  'landing.footer.licenses': 'Licencias',
} satisfies Record<MessageKey, string>;
