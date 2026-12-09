// English strings, the source of the message keys. Flat dotted keys; `{name}`
// placeholders are filled by t(). "Crinkl" is never translated. Data people typed or
// the OCR read, and CSV and archive headers, never go through here.
export const en = {
  'nav.label': 'Main',
  'nav.tabsLabel': 'Main tabs',
  'nav.brand': 'Crinkl home',
  'nav.home': 'Home',
  'nav.clients': 'Clients',
  'nav.receipts': 'Receipts',
  'nav.statements': 'Statements',
  'nav.reconcile': 'Reconcile',
  'nav.reports': 'Reports',
  'nav.exports': 'Exports',
  'nav.settings': 'Settings',
  'nav.help': 'Help & licenses',
  'nav.more': 'More',
  'nav.add': 'Add',
  'nav.addReceipts': 'Add receipts',

  'search.label': 'Search',
  'search.placeholder': 'Search receipts, vendors, clients',
  'search.soonButton': 'Search (coming soon)',

  'switcher.all': 'All clients',
  'switcher.client': 'Client',
  'switcher.current': 'Client: {name}',
  'switcher.choose': 'Choose a client',
  'switcher.loading': 'Loading…',
  'switcher.error': 'Could not load clients.',
  'switcher.empty': 'No clients yet.',
  'switcher.find': 'Find a client',
  'switcher.findPlaceholder': 'Type a client name',
  'switcher.recent': 'Recent',
  'switcher.allGroup': 'Clients',
  'switcher.noMatch': 'No clients match.',
  'switcher.results': 'Results: {count}',

  'topbar.help': 'Help',

  'account.label': 'Account',
  'account.signOut': 'Sign out',

  'lang.label': 'Language',
  'lang.en': 'English',
  'lang.es': 'Español',

  'soon.pill': 'Soon',
  'soon.badge': 'Coming soon',
  'soon.computer': 'Works best on a computer.',
  'soon.steps': 'How it will work',
  'soon.goToExports': 'Go to exports',
  'soon.noReceipt': 'No receipt yet',

  'soon.statements.title': 'Statements',
  'soon.statements.headline': 'Statements and receipts, matched for you',
  'soon.statements.promise':
    "Upload a client's bank or card statement. Crinkl reads every charge and pairs it with the receipt you already have, so you only chase what's missing.",
  'soon.statements.step1.title': 'Upload a statement',
  'soon.statements.step1.body': "PDF from the client's bank or card. Read on this device, like receipts.",
  'soon.statements.step2.title': 'See the matches',
  'soon.statements.step2.body': 'Each charge shows its receipt, or a clear flag when one is missing.',
  'soon.statements.step3.title': 'Export for the return',
  'soon.statements.step3.body': 'One file with every charge and its receipt, ready for tax prep.',
  'soon.statements.meantime': "In the meantime, export a client's receipts as a spreadsheet or yearly archive.",

  'soon.reconcile.title': 'Reconcile',
  'soon.reconcile.headline': 'Close out each month with nothing left to chase',
  'soon.reconcile.promise':
    "Check a client's statement against the receipts Crinkl has matched. See what's settled and what still needs a receipt, then mark the month done.",
  'soon.reconcile.step1.title': 'Pick a client and a month',
  'soon.reconcile.step1.body': 'Choose the statement period you want to close.',
  'soon.reconcile.step2.title': "Review what doesn't match",
  'soon.reconcile.step2.body': 'Charges with no receipt and receipts with no charge are listed side by side.',
  'soon.reconcile.step3.title': 'Mark the month done',
  'soon.reconcile.step3.body': 'Everyone at the firm can see which months are finished.',
  'soon.reconcile.meantime': "In the meantime, export a client's confirmed receipts to check against their statement.",

  'soon.reports.title': 'Reports',
  'soon.reports.headline': 'See where the money went',
  'soon.reports.promise':
    "Totals for each client by vendor, payment method and month, ready to share with the client or bring into tax prep.",
  'soon.reports.step1.title': 'Choose a client and a period',
  'soon.reports.step1.body': 'A month, a quarter or the whole tax year.',
  'soon.reports.step2.title': 'See the totals',
  'soon.reports.step2.body': 'Spending grouped by vendor, payment method and month.',
  'soon.reports.step3.title': 'Download the report',
  'soon.reports.step3.body': 'A file to share with the client or keep with the return.',
  'soon.reports.meantime': "In the meantime, download a CSV of a client's receipts and total it in a spreadsheet.",

  'settings.title': 'Settings',
  'settings.languageHint': 'Saved on this device.',
  'settings.account': 'Account',
  'settings.changePassword': 'Change password',
  'settings.firm': 'Firm and staff',
  'settings.firmSoon': "Add staff and manage your firm's details here.",

  'more.title': 'More',
} as const;

export type MessageKey = keyof typeof en;
