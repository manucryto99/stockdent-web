/* StockDent — traduction de l'interface (français par défaut, anglais en option)
   Principe : l'interface est écrite en français ; en anglais, chaque texte affiché
   (textes, libellés, messages, confirmations) est traduit à la volée. */
'use strict';
(function () {
  const LANG = (() => { try { return (JSON.parse(localStorage.getItem('sd_settings')) || {}).lang || 'fr'; } catch { return 'fr'; } })();
  window.LANG = LANG;
  window.LOC = () => (LANG === 'en' ? 'en-GB' : 'fr-FR');
  document.documentElement.lang = LANG;

  // ---------- Textes fixes ----------
  const D = {
    // Navigation et en-tête
    'Scanner': 'Scan', 'Stock': 'Stock', 'Alertes': 'Alerts', 'Historique': 'History', 'Réglages': 'Settings',
    'Local': 'Local', 'Sans cabinet': 'No practice', 'Non connecté': 'Signed out',
    // Scanner
    '＋ Entrée en stock': '＋ Stock in', '－ Sortie': '－ Stock out', '＋ Entrée': '＋ In',
    'Caméra arrêtée': 'Camera off', 'Démarrer la caméra': 'Start camera', 'Arrêter la caméra': 'Stop camera',
    'Ou saisir / coller un code — avec une douchette, scannez directement, sans cliquer': 'Or type / paste a code — with a barcode scanner, just scan, no need to click',
    'Validez ou annulez la fiche en cours avant de scanner': 'Confirm or cancel the open sheet before scanning',
    'Code-barres…': 'Barcode…', 'OK': 'OK',
    "Pas de code sur l'emballage ? Ajoutez le produit depuis l'onglet Stock.": 'No code on the packaging? Add the product from the Stock tab.',
    'Lecteur indisponible (pas de connexion au premier lancement ?)': 'Scanner unavailable (no connection on first launch?)',
    'Caméra inaccessible : autorisez-la dans le navigateur.': 'Camera unavailable: allow it in your browser.',
    'Aucun lot ni date trouvés dans ce code': 'No lot or date found in this code',
    "Ce code ne contient que le lot / la date. Scannez d'abord le code produit.": 'This code only contains the lot / date. Scan the product code first.',
    'Code illisible': 'Unreadable code', 'Visez le code lot / péremption': 'Aim at the lot / expiry code',
    'Nouveau produit': 'New product', 'Nom du produit': 'Product name', 'Catégorie': 'Category', 'Alerte si ≤': 'Alert if ≤', 'Alerte si stock ≤': 'Alert if stock ≤',
    'ex. Composite A2 seringue 4 g': 'e.g. Composite A2 syringe 4 g', 'ex. Restauration': 'e.g. Restorative',
    "Produit inconnu dans le stock : impossible de le sortir. Passez en « Entrée » pour l'enregistrer.": 'Product not in stock: it cannot be removed. Switch to “In” to register it.',
    'Lot': 'Lot', 'Péremption': 'Expiry', '📷 Scanner le code lot / péremption': '📷 Scan the lot / expiry code',
    'Lot (le plus proche de la péremption sera sorti en premier)': 'Lot (the one expiring first is removed first)',
    'Aucun exemplaire en stock': 'None in stock', 'Quantité': 'Quantity', 'En stock :': 'In stock:',
    'Annuler': 'Cancel', 'Ajouter au stock': 'Add to stock', 'Retirer du stock': 'Remove from stock',
    'Stock modifié au même moment sur un autre appareil : réessayez': 'Stock changed on another device at the same time: try again',
    "Stock à jour, mais mouvement non inscrit dans l'historique": 'Stock updated, but the movement could not be saved to the history',
    'Produit introuvable : il a peut-être été supprimé par un collègue': 'Product not found: a colleague may have deleted it',
    'Indiquez le nom du produit': 'Enter the product name', 'Plus aucun exemplaire en stock pour ce produit': 'No more units in stock for this product',
    'Recherche du nom dans la base publique des dispositifs médicaux…': 'Looking up the name in the public medical device database…',
    'Introuvable dans les bases publiques : saisissez le nom une fois.': 'Not found in public databases: enter the name once.',
    'Recherche du nom…': 'Looking up the name…', 'Recherche…': 'Searching…',
    'Recherche dans la base commune StockDent…': 'Searching the StockDent shared database…',
    'Recherche dans les bases officielles (EUDAMED, FDA)…': 'Searching the official databases (EUDAMED, FDA)…',
    'Introuvable dans les bases : saisissez le nom une fois.': 'Not found in the databases: enter the name once.',
    'StockDent (validé)': 'StockDent (validated)', 'EUDAMED + GUDID': 'EUDAMED + GUDID',
    'noms officiels mémorisés': 'official names cached', "✏️ Corriger le nom d'un produit": '✏️ Fix a product name',
    "Corriger le nom d'un produit": 'Fix a product name',
    "Le nom validé ici remplace, pour tous les cabinets, celui des bases officielles et des saisies des cabinets. Le nom qu'un cabinet a lui-même enregistré reste prioritaire chez lui.": "The name validated here replaces, for all practices, the official databases' name and the practices' entries. A name a practice saved itself still takes priority for that practice.",
    'Code produit (GTIN 14 chiffres ou HIBC)': 'Product code (14-digit GTIN or HIBC)', 'Voir': 'View', 'Retour': 'Back',
    'Nom officiel': 'Official name', 'Saisies des cabinets': "Practices' entries", 'aucune': 'none',
    'introuvable dans les bases officielles': 'not found in the official databases', 'pas encore recherché': 'not searched yet',
    'Effacer ces saisies': 'Delete these entries', 'Nom validé': 'Validated name',
    'Valider ce nom pour tous les cabinets': 'Validate this name for all practices',
    'Effacer les saisies des cabinets pour ce code ?': "Delete the practices' entries for this code?",
    'Saisies effacées': 'Entries deleted', 'Nom trop court': 'Name too short', "Réservé à l'administrateur": 'Administrator only',
    'Créations': 'Sign-ups', 'Jours': 'Days', 'Semaines': 'Weeks', 'Mois': 'Months', 'Comptes': 'Accounts', 'Cabinets': 'Practices',
    '12 derniers jours': 'last 12 days', '12 dernières semaines': 'last 12 weeks', '12 derniers mois': 'last 12 months',
    'Graphique indisponible': 'Chart unavailable', 'Chargement…': 'Loading…', 'Base commune': 'Shared database',
    'produits connus': 'known products', 'saisies des cabinets': "practices' entries",
    'Noms partagés par les cabinets et noms officiels mémorisés': 'Names shared by practices and cached official names',
    'Admin': 'Admin', '↻ Actualiser': '↻ Refresh', 'Export CSV des comptes': 'Export accounts (CSV)',
    'Europe · API publique de la Commission': 'Europe · European Commission public API', 'Quota atteint': 'Quota reached',
    'quota mensuel épuisé, relais par les autres bases': 'monthly quota used up, other databases take over',
    'Clé refusée': 'Key rejected', 'vérifier BEUDAMED_API_KEY dans Supabase': 'check BEUDAMED_API_KEY in Supabase',
    'Adhésifs & mordançage': 'Adhesives & etching', 'Anesthésie': 'Anaesthesia', 'Chirurgie & implantologie': 'Surgery & implants',
    'Ciments & scellement': 'Cements & luting', 'Composites & restauration': 'Composites & restorative', 'Consommables à usage unique': 'Single-use consumables',
    'Empreintes': 'Impressions', 'Endodontie': 'Endodontics', 'Équipement & petit matériel': 'Equipment & small devices', 'Hygiène & désinfection': 'Hygiene & disinfection',
    'Instruments': 'Instruments', 'Instruments rotatifs': 'Rotary instruments', 'Orthodontie': 'Orthodontics', 'Prophylaxie & blanchiment': 'Prevention & whitening',
    'Prothèse & CFAO': 'Prosthetics & CAD/CAM', 'Radiologie': 'Radiology', '— Sans catégorie —': '— No category —', '➕ Nouvelle catégorie…': '➕ New category…',
    'Nom de la nouvelle catégorie': 'New category name', '✨ suggérée': '✨ suggested',
    'Aucune catégorie évidente : choisissez-la dans la fiche du produit': 'No obvious category: pick it in the product sheet',
    'Évolution des alertes': 'Alert trends', '30 jours': '30 days', '90 jours': '90 days', 'Périmés': 'Expired', 'Bientôt périmés': 'Expiring soon',
    'Stock bas': 'Low stock', 'Historique indisponible': 'History unavailable',
    "L'historique se remplit jour après jour : un point est enregistré chaque soir pour le cabinet.": 'History builds up day by day: one point is saved every evening for the practice.',
    'Flèches : évolution sur 7 jours. Un point est enregistré chaque soir pour le cabinet.': 'Arrows: change over 7 days. One point is saved every evening for the practice.',
    'Aide et informations': 'Help and information', "Mode d'emploi": 'User guide', 'Comment fonctionne StockDent': 'How StockDent works',
    'Nous contacter': 'Contact us', 'Mentions légales': 'Legal notice', "Confidentialité et conditions d'utilisation": 'Privacy and terms of use',
    'Aide': 'Help', 'Contact': 'Contact', 'En créant un compte, vous acceptez les': 'By creating an account, you accept the',
    "conditions d'utilisation": 'terms of use', 'et la': 'and the', 'politique de confidentialité': 'privacy policy', 'Aide indisponible': 'Help unavailable',
    'Tout ouvrir': 'Open all', 'Tout fermer': 'Close all', 'produits': 'products', 'produit': 'product', 'unités': 'units', 'unité': 'unit',
    "Prix d'achat unitaire (€, facultatif)": 'Unit purchase price (€, optional)', 'Prix unitaire (€)': 'Unit price (€)', 'ex. 12,50': 'e.g. 12.50',
    'Valeur en stock :': 'Stock value:', 'Valeur du stock': 'Stock value', 'produits sans prix': 'products without a price', 'produit sans prix': 'product without a price',
    'Tous les produits ont un prix': 'All products have a price', 'Valeur périmée': 'Expired value', 'À utiliser vite': 'Use soon', 'Prix invalide': 'Invalid price',
    "Pour continuer à utiliser StockDent, activez l'abonnement du cabinet.": 'To keep using StockDent, activate the practice subscription.',
    "L'administrateur du cabinet doit activer l'abonnement.": 'The practice administrator must activate the subscription.',
    'mois': 'month', 'ou': 'or', 'an': 'year', '(2 mois offerts)': '(2 months free)', 'Pour tout le cabinet': 'For the whole practice', 'Utilisateurs illimités': 'Unlimited users',
    "L'abonnement en ligne arrive très bientôt.": 'Online subscription is coming very soon.', 'En attendant, écrivez à': 'Meanwhile, write to', 'Vos données sont conservées.': 'Your data is kept.',
    'Prix des produits en stock': 'Prices of products in stock', "produits en stock n'ont pas encore de prix d'achat.": 'products in stock have no purchase price yet.',
    "produit en stock n'a pas encore de prix d'achat.": 'product in stock has no purchase price yet.',
    "Indiquez le prix unitaire pour calculer la valeur du stock ; laissez vide ceux que vous ne connaissez pas.": "Enter the unit price to calculate the stock value; leave blank the ones you don't know.",
    'en stock': 'in stock', 'Plus tard': 'Later', 'Fermer': 'Close', 'Enregistrer les prix': 'Save prices', "Ne plus me le proposer à l'ouverture": 'Stop suggesting this at start-up',
    "Vous pourrez compléter les prix depuis l'onglet Stock": 'You can fill in prices from the Stock tab', 'Compléter les prix': 'Fill in prices',
    'Tous les produits en stock ont un prix': 'All products in stock have a price',
    '🔄 Récupérer les prix automatiquement': '🔄 Fetch prices automatically', 'Recherche des prix…': 'Looking up prices…',
    'Aucun prix à récupérer': 'No prices to fetch', 'Récupération des prix impossible pour le moment': 'Prices cannot be fetched right now',
    'Aucun nouveau prix trouvé pour vos produits': 'No new price found for your products',
    'Prix récupéré du catalogue fournisseur importé': 'Price taken from the imported supplier catalogue',
    'Prix de référence : médiane constatée dans plusieurs cabinets (estimation)': 'Reference price: median seen in several practices (estimate)',
    'Recherche de prix en ligne': 'Online price search', 'stock unique non renouvelé': 'one-off allowance, not renewed', 'recherche web de secours': 'fallback web search', 'quota mensuel': 'monthly quota', 'restantes': 'left', 'Quotas indisponibles pour le moment': 'Quotas unavailable right now', 'estimation': 'estimate',
    'requêtes restantes, stock unique non renouvelé': 'queries left, one-off allowance (not renewed)', "aujourd'hui": 'today', 'ce mois': 'this month',
    'requêtes restantes ce mois': 'queries left this month', 'prix trouvés': 'prices found', 'clé absente': 'no key', 'épuisé': 'used up', 'presque épuisé': 'almost used up', 'à surveiller': 'keep an eye on it',
    'produits recherchés (mis en cache 90 jours, partagés entre cabinets)': 'products searched (cached for 90 days, shared between practices)',
    '🏷️ Attribuer les fournisseurs': '🏷️ Assign suppliers', 'Attribuer': 'Assign', 'Fabricant inconnu': 'Unknown manufacturer', 'Fabricant': 'Manufacturer', 'Fournisseurs': 'Suppliers',
    'Cochez des produits (ou un fabricant entier), puis choisissez le fournisseur chez qui vous les commandez.': 'Tick products (or a whole manufacturer), then choose the supplier you order them from.',
    'Seulement les produits sans fournisseur': 'Only products without a supplier', '✅ Tous les produits ont un fournisseur.': '✅ All products have a supplier.',
    'produit(s) sans fournisseur.': 'product(s) without a supplier.', 'Le fournisseur sert à regrouper la liste de commande.': 'The supplier is used to group the order list.',
    '📦 Livraison de (facultatif)': '📦 Delivery from (optional)', '📦 Livraison de': '📦 Delivery from', 'fournisseur (facultatif)': 'supplier (optional)', "Attribué aux produits scannés, jusqu'à la fermeture.": 'Applied to scanned products until you close the app.', "Les produits scannés en entrée seront rattachés à ce fournisseur jusqu'à la fermeture de l'appli.": 'Products scanned in will be linked to this supplier until you close the app.',
    'Ouvrir le site': 'Open website', 'Ajouter le site': 'Add website', 'Commandé': 'Ordered', 'par e-mail': 'by email', '📦 en commande': '📦 on order', 'En commande depuis le': 'On order since', 'le': 'on',
    'Rien d\'autre à commander pour le moment.': 'Nothing else to order right now.', 'Annuler': 'Cancel', 'réf.': 'ref.', 'Chercher sur le site': 'Search on the website',
    "🌐 ouvre le site du fournisseur et copie la liste. 🔎 cherche le produit sur ce site (sa référence est copiée). ✅ passe les produits cochés « en commande » jusqu'à leur réception.": '🌐 opens the supplier website and copies the list. 🔎 searches the product on that website (its reference is copied). ✅ marks the ticked products as “on order” until they are received.',
    'Ils sortent de cette liste dès que la livraison est scannée en entrée.': 'They leave this list as soon as the delivery is scanned in.',
    'Adresse du site de commande de': 'Ordering website for', 'Liste copiée : connectez-vous puis utilisez 🔎 ou la commande rapide du site': 'List copied: sign in, then use 🔎 or the website quick order',
    'Adresse du site de commande de chaque fournisseur, utilisée par la liste de commande (🌐). Un nouveau fournisseur ajoute une ligne ici.': 'Ordering website of each supplier, used by the order list (🌐). A new supplier adds a line here.',
    'Nouveau fournisseur': 'New supplier', 'Ce fournisseur existe déjà': 'This supplier already exists', 'produit(s)': 'product(s)', 'options': 'options', 'https://… (site de commande)': 'https://… (ordering website)',
    'Recherche sur le site (facultatif, {q} = référence)': 'Website search (optional, {q} = reference)', 'E-mail de commande (facultatif)': 'Ordering email (optional)', 'Aucun fournisseur pour le moment.': 'No supplier yet.',
    'Liste de commande': 'Order list', '🛒 Liste de commande': '🛒 Order list', 'Fournisseur non renseigné': 'Supplier not set', 'Fournisseur': 'Supplier',
    'stock bas': 'low stock', 'rupture': 'out of stock', 'stock': 'stock', 'sans prix': 'without a price', 'E-mail': 'Email', 'Copier': 'Copy', 'Montant estimatif': 'Estimated amount',
    'Produits en stock bas ou dont la rupture est prévue sous': 'Products with low stock or expected to run out within', 'jours. Quantités suggérées pour couvrir': 'days. Suggested quantities cover',
    'jours de consommation (moyenne des 90 derniers jours) ; modifiables.': 'days of use (average over the last 90 days); you can change them.',
    'Estimation à partir des prix connus (catalogue, saisis, référence ou web). Touchez un produit pour renseigner son fournisseur ou son prix.': 'Estimate based on known prices (catalogue, entered, reference or web). Tap a product to set its supplier or price.',
    'Export CSV': 'CSV export', 'Commande': 'Order', 'Copiez la liste :': 'Copy the list:', 'Adresse e-mail de commande de': 'Ordering email address for', '(facultatif, mémorisée)': '(optional, remembered)',
    'Aucun produit sélectionné': 'No product selected', 'Rien à commander pour le moment': 'Nothing to order right now', 'consommation': 'use', 'Consommation': 'Use', 'sur': 'over', 'jours': 'days', 'stock pour': 'stock for',
    'Prévenir si le stock couvre moins de (jours)': 'Warn when stock covers less than (days)', 'Commander pour couvrir (jours)': 'Order enough for (days)',
    'Selon la consommation moyenne des 90 derniers jours (0 = désactivé).': 'Based on average use over the last 90 days (0 = off).',
    'Fournisseur de ce catalogue (facultatif)': 'Supplier of this catalogue (optional)', 'ex. Henry Schein, Dentaltix…': 'e.g. Henry Schein, Dentaltix…', 'ex. Henry Schein': 'e.g. Henry Schein',
    '🔎 prix web indicatif': '🔎 indicative web price', '🔎 Chercher le prix en ligne': '🔎 Search the price online', 'Recherche en ligne…': 'Searching online…',
    'Prix web indicatif': 'Indicative web price', 'médiane de': 'median of', 'offres': 'offers', 'offre': 'offer', 'Utiliser ce prix': 'Use this price',
    'Aucun prix trouvé en ligne pour ce produit.': 'No price found online for this product.', 'Recherche impossible pour le moment.': 'Search unavailable right now.',
    'La recherche de prix en ligne n\'est pas encore activée.': 'Online price search is not enabled yet.',
    'Aucun nouveau prix trouvé (recherche en ligne pas encore activée)': 'No new price found (online search not enabled yet)',
    'Prix web indicatif : médiane des offres trouvées en ligne (à vérifier)': 'Indicative web price: median of offers found online (to be checked)',
    '🔄 catalogue fournisseur': '🔄 supplier catalogue', '🔄 prix de référence': '🔄 reference price', 'Colonne prix unitaire (facultatif)': 'Unit price column (optional)',
    'catalogue importé': 'imported catalogue', 'catalogue': 'catalogue', 'Base commune StockDent': 'StockDent shared database',
    'produits dans la base commune': 'products in the shared database', 'contributions des cabinets': 'contributions from practices',
    // Stock
    'Rechercher…': 'Search…', 'À surveiller': 'To watch', 'Sans catégorie': 'Uncategorised', 'Aucun résultat': 'No results',
    'Stock vide.': 'Stock is empty.', 'Scannez un produit en mode « Entrée » pour commencer.': 'Scan a product in “Stock in” mode to get started.',
    'Périmé': 'Expired', 'Rupture': 'Out of stock', 'Bientôt périmé': 'Expiring soon', 'Stock bas': 'Low stock',
    'Nom': 'Name', 'Code-barres (facultatif)': 'Barcode (optional)', 'Laisser vide si aucun code': 'Leave empty if there is no code',
    'Lots en stock': 'Lots in stock', 'Ajouter des exemplaires': 'Add units', 'Qté': 'Qty',
    'Supprimer': 'Delete', 'Fermer': 'Close', 'Enregistrer': 'Save', 'Nom obligatoire': 'Name required',
    'Ce code est déjà associé à un autre produit': 'This code is already linked to another product',
    'Produit supprimé': 'Product deleted', 'Enregistré': 'Saved', 'périmé': 'expired',
    // Alertes
    'Périmés': 'Expired', 'Stock bas / à commander': 'Low stock / to order', 'Rupture de stock': 'Out of stock',
    'Copier la liste à commander': 'Copy the order list', '✅ Aucune alerte.': '✅ No alerts.',
    'Rien de périmé et aucun stock bas.': 'Nothing expired and no low stock.', 'Liste copiée': 'List copied',
    'Copiez la liste :': 'Copy the list:', 'À commander :': 'To order:', 'À remplacer (périmés) :': 'To replace (expired):',
    // Historique
    "Aucun mouvement pour l'instant.": 'No movements yet.',
    // Réglages
    'Utilisateur': 'User', "Votre prénom (affiché dans l'historique)": 'Your first name (shown in the history)',
    'Alerter combien de jours avant la péremption': 'Alert how many days before expiry', 'Rallumer la caméra automatiquement': 'Restart the camera automatically',
    'Langue': 'Language',
    'Vous êtes administrateur': 'You are the administrator', 'Membre': 'Member',
    "Gérer l'équipe": 'Manage the team', "Voir l'équipe": 'View the team',
    'Afficher le cabinet dans la liste des cabinets StockDent': 'Show the practice in the StockDent practice list',
    'Nom du cabinet': 'Practice name', 'Renommer': 'Rename', 'Nouveau code du cabinet (6 chiffres)': 'New practice code (6 digits)', 'Changer': 'Change',
    'Administration StockDent': 'StockDent administration', 'Comptes, cabinets et activité sur toute la plateforme.': 'Accounts, practices and activity across the whole platform.',
    'Ouvrir le tableau de bord': 'Open the dashboard', 'Compte et partage': 'Account and sharing', 'Connexion requise.': 'Sign-in required.',
    'Mode local : les données restent sur ce téléphone, sans partage.': 'Local mode: data stays on this phone, not shared.',
    'Déconnexion': 'Sign out', 'Utiliser en local': 'Use locally', 'Activer le partage (compte + cabinet)': 'Enable sharing (account + practice)',
    'Serveur personnalisé (avancé)': 'Custom server (advanced)', 'Laisser vide pour utiliser le serveur StockDent.': 'Leave empty to use the StockDent server.',
    'URL du projet': 'Project URL', 'Clé publique (anon / publishable)': 'Public key (anon / publishable)',
    'Après connexion, utilisez « Envoyer les données locales » pour transférer ce stock dans la base partagée.': 'After signing in, use “Send local data” to move this stock to the shared database.',
    'Envoyer les données locales vers Supabase': 'Send local data to Supabase',
    'Mon compte': 'My account', 'Quitter le cabinet': 'Leave the practice', 'Supprimer mon compte': 'Delete my account',
    'Notifications': 'Notifications', "Un résumé des alertes s'affiche une fois par jour à l'ouverture de l'appli.": 'An alert summary is shown once a day when you open the app.',
    'Notifications activées ✓': 'Notifications on ✓', 'Activer les notifications': 'Turn on notifications',
    'Notifications non prises en charge sur ce navigateur': 'Notifications are not supported on this browser',
    'Bases de données produits': 'Product databases', 'Vérifier': 'Check',
    "Bases publiques interrogées pour trouver le nom d'un produit scanné.": 'Public databases used to find the name of a scanned product.',
    'Vérification…': 'Checking…', 'Vérification en cours…': 'Checking…', 'Europe': 'Europe', 'prioritaire': 'primary', 'États-Unis': 'United States', 'relais': 'fallback', 'API publique de la Commission': 'European Commission public API',
    'Disponible': 'Available', 'En panne': 'Down', 'Hors ligne': 'Offline', 'recherche de produits indisponible': 'product search unavailable',
    'délai dépassé': 'timed out', 'injoignable': 'unreachable', 'aucune base disponible : saisissez le nom à la main': 'no database available: enter the name manually',
    'Impossible de joindre le service de recherche. Vérifiez la connexion.': 'Cannot reach the lookup service. Check your connection.',
    'Bases produits : tout est rétabli ✓': 'Product databases: everything is back ✓',
    'le relais est assuré par l\'autre base.': 'the other database is taking over.', 'les noms ne seront pas trouvés automatiquement.': 'names will not be found automatically.',
    'Catalogue produits': 'Product catalogue', 'Importer un fichier (.xlsx, .xls, .csv, .pdf)': 'Import a file (.xlsx, .xls, .csv, .pdf)',
    'Aucun code-barres trouvé dans ce PDF (catalogue scanné en image ?)': 'No barcode found in this PDF (catalogue scanned as an image?)',
    'Code-barres': 'Barcode', 'Désignation': 'Description', 'Vider le catalogue': 'Clear the catalogue',
    "Vider tout le catalogue ? (le stock n'est pas touché)": 'Clear the whole catalogue? (stock is not affected)', 'Catalogue vidé': 'Catalogue cleared',
    'Données': 'Data', 'Export Excel (CSV)': 'Excel export (CSV)', 'Sauvegarde': 'Backup', 'Restaurer une sauvegarde': 'Restore a backup',
    'Remplacer le stock actuel par cette sauvegarde ?': 'Replace the current stock with this backup?', 'Sauvegarde restaurée': 'Backup restored', 'Fichier invalide': 'Invalid file',
    'Tester un code': 'Test a code', 'Collez un code pour voir comment il est décodé': 'Paste a code to see how it is decoded',
    'Cabinet visible dans la liste': 'Practice shown in the list', 'Cabinet retiré de la liste': 'Practice removed from the list',
    'Nom inchangé': 'Name unchanged', 'Les membres devront utiliser ce nouveau nom pour inviter quelqu\'un.': 'Members will need to use this new name to invite someone.',
    'Cabinet renommé': 'Practice renamed', 'Le code doit comporter 6 chiffres': 'The code must have 6 digits', 'Code du cabinet modifié': 'Practice code changed',
    'Vous êtes le dernier membre : quitter supprimera le cabinet et TOUT son stock. Continuer ?': 'You are the last member: leaving will delete the practice and ALL its stock. Continue?',
    'Vous avez quitté le cabinet': 'You left the practice', "Utiliser l'appli en local sur ce téléphone (sans partage) ?": 'Use the app locally on this phone (no sharing)?',
    'Données envoyées': 'Data sent', 'Lecture du fichier…': 'Reading the file…',
    // Import de catalogue
    'Importer le catalogue': 'Import the catalogue', 'Colonne code-barres (EAN / GTIN / UDI)': 'Barcode column (EAN / GTIN / UDI)',
    'Colonne désignation': 'Description column', 'Colonne catégorie (facultatif)': 'Category column (optional)', '— aucune —': '— none —',
    'Importer': 'Import', 'Import en cours…': 'Importing…', 'Fichier vide ou illisible': 'Empty or unreadable file',
    // Administration
    'Administration': 'Administration', 'Cabinets': 'Practices', 'Comptes': 'Accounts', 'comptes': 'accounts', 'rattachés à un cabinet': 'linked to a practice', 'cabinets': 'practices',
    'comptes sur 7 j': 'accounts in 7 days', 'comptes sur 30 j': 'accounts in 30 days', 'cabinets actifs 30 j': 'active practices 30 d',
    'cabinets payants': 'paying practices', 'cabinets en essai': 'practices on trial', 'offerts / expirés': 'free / expired',
    "Modifier l'accès…": 'Change access…', '+1 mois payé': '+1 paid month', '+1 an payé': '+1 paid year', 'Essai +14 jours': 'Trial +14 days',
    'Offert': 'Free', "Couper l'accès": 'Cut access', 'Export CSV': 'CSV export', 'Accès mis à jour': 'Access updated', 'Accès réservé': 'Restricted access',
    'sans cabinet': 'no practice', '(admin)': '(admin)', 'Abonnement actif': 'Active subscription', 'Essai terminé': 'Trial ended',
    // Équipe
    'Équipe': 'Team', 'administrateur': 'administrator', 'membre': 'member', 'Changer le rôle': 'Change role', 'Retirer': 'Remove',
    '★ nommer administrateur · ↓ repasser membre · ✕ retirer du cabinet (son compte est conservé).': '★ make administrator · ↓ back to member · ✕ remove from the practice (their account is kept).',
    'Équipe mise à jour': 'Team updated',
    // Suppression du compte
    'Pensez à exporter votre stock avant.': 'Remember to export your stock first.',
    'Vous êtes le seul membre du cabinet : le cabinet, son stock, son catalogue et son historique seront aussi supprimés.': 'You are the only member of the practice: the practice, its stock, catalogue and history will also be deleted.',
    'Le stock du cabinet est conservé pour les autres membres.': 'The practice stock is kept for the other members.',
    'Exporter mon stock (Excel)': 'Export my stock (Excel)', 'Tapez SUPPRIMER pour confirmer': 'Type DELETE to confirm', 'Votre compte a été supprimé.': 'Your account has been deleted.',
    'sera supprimé définitivement.': 'will be permanently deleted.', 'Votre compte': 'Your account',
    // Fin d'essai
    "Période d'essai terminée": 'Trial period ended', "L'essai gratuit de 14 jours du cabinet": 'The 14-day free trial of practice', 'est terminé.': 'has ended.',
    "Pour continuer à utiliser StockDent, activez l'abonnement du cabinet. L'abonnement en ligne arrive très bientôt. Vos données sont conservées.": 'To keep using StockDent, activate the practice subscription. Online subscription is coming very soon. Your data is kept.',
    "L'administrateur du cabinet doit activer l'abonnement. L'abonnement en ligne arrive très bientôt. Vos données sont conservées.": 'The practice administrator must activate the subscription. Online subscription is coming very soon. Your data is kept.',
    "J'ai activé l'abonnement : actualiser": 'I activated the subscription: refresh', 'Se déconnecter': 'Sign out',
    // Connexion et compte
    'Connexion': 'Sign in', 'Créer un compte': 'Create an account', 'Connectez-vous avec votre compte StockDent.': 'Sign in with your StockDent account.',
    'Chaque personne du cabinet a son propre compte. Vous rejoindrez ensuite votre cabinet (ou le créerez).': 'Each person in the practice has their own account. You will then join your practice (or create it).',
    'E-mail': 'Email', "Confirmez l'e-mail": 'Confirm email', 'Mot de passe': 'Password', 'Mot de passe (6 caractères minimum)': 'Password (6 characters minimum)',
    'Créer mon compte': 'Create my account', 'Se connecter': 'Sign in', "J'ai déjà un compte": 'I already have an account', 'Mot de passe oublié ?': 'Forgot password?',
    'Utiliser en local (sans partage)': 'Use locally (no sharing)', 'Vouliez-vous dire': 'Did you mean',
    'E-mail et mot de passe obligatoires': 'Email and password required', 'Adresse e-mail invalide': 'Invalid email address',
    'Les deux adresses e-mail ne correspondent pas': 'The two email addresses do not match', 'Adresse corrigée : confirmez-la': 'Address corrected: please confirm it',
    'E-mail ou mot de passe incorrect': 'Incorrect email or password', 'Annuler = corriger': 'Cancel = correct it',
    'Confirmez votre adresse e-mail': 'Confirm your email address', 'Compte créé.': 'Account created.', "Votre adresse n'est pas encore confirmée.": 'Your address is not confirmed yet.',
    'Un e-mail a été envoyé à': 'An email was sent to', ": saisissez le code qu'il contient, ou touchez son lien. Pensez aux spams.": ': enter the code it contains, or tap its link. Check your spam folder.',
    'Code reçu par e-mail': 'Code received by email', 'Confirmer': 'Confirm', "Renvoyer l'e-mail": 'Resend the email', 'Mauvaise adresse ? Recommencer': 'Wrong address? Start again',
    "Patientez une minute avant de renvoyer l'e-mail": 'Wait a minute before resending the email', 'E-mail renvoyé': 'Email resent', 'Code invalide': 'Invalid code',
    'Code incorrect ou expiré': 'Incorrect or expired code', 'Adresse confirmée': 'Address confirmed', 'Adresse e-mail confirmée': 'Email address confirmed',
    'Mot de passe oublié': 'Forgot password', 'Saisissez votre e-mail : vous recevrez un code (et un lien) pour choisir un nouveau mot de passe.': 'Enter your email: you will receive a code (and a link) to choose a new password.',
    'Recevoir le code': 'Get the code', "J'ai reçu un code": 'I received a code', 'Retour à la connexion': 'Back to sign in', 'Indiquez votre e-mail': 'Enter your email',
    'Trop de demandes : patientez quelques minutes avant de redemander un code': 'Too many requests: wait a few minutes before asking for a new code',
    'E-mail envoyé (pensez aux spams)': 'Email sent (check your spam folder)', 'Nouveau mot de passe': 'New password', 'Code envoyé à': 'Code sent to',
    "(valable environ une heure). Vous pouvez aussi toucher le lien de l'e-mail.": "(valid for about an hour). You can also tap the link in the email.",
    'Nouveau mot de passe (6 caractères minimum)': 'New password (6 characters minimum)', 'Confirmez le mot de passe': 'Confirm the password',
    'Valider': 'Confirm', 'Renvoyer un code': 'Resend a code', 'Mot de passe trop court': 'Password too short',
    'Les mots de passe ne correspondent pas': 'The passwords do not match', 'Mot de passe modifié': 'Password changed',
    'Choisissez un nouveau mot de passe': 'Choose a new password',
    // Cabinet
    'Votre cabinet dentaire': 'Your dental practice', 'Rejoindre un cabinet': 'Join a practice', 'Créer un cabinet': 'Create a practice',
    'Chaque compte est rattaché à un seul cabinet et ne voit que son stock.': 'Each account belongs to a single practice and only sees its stock.',
    'Choisissez votre cabinet': 'Choose your practice', '— Choisir dans la liste —': '— Choose from the list —', "Mon cabinet n'est pas dans la liste": 'My practice is not in the list',
    'Nom exact du cabinet': 'Exact practice name', 'ex. Cabinet dentaire des Lilas': 'e.g. Lilac Dental Practice',
    'Choisissez un code à 6 chiffres': 'Choose a 6-digit code', 'Code du cabinet (6 chiffres)': 'Practice code (6 digits)', 'Confirmez le code': 'Confirm the code',
    'Afficher mon cabinet dans la liste': 'Show my practice in the list',
    'Les membres de votre équipe le trouveront plus facilement. Le code reste secret. Modifiable dans Réglages.': 'Your team members will find it more easily. The code stays secret. Can be changed in Settings.',
    'Communiquez ensuite le nom exact du cabinet et ce code aux personnes à ajouter.': 'Then share the exact practice name and this code with the people to add.',
    "Demandez le nom exact du cabinet et son code à l'administrateur.": 'Ask the administrator for the exact practice name and its code.',
    'Créer le cabinet': 'Create the practice', 'Rejoindre': 'Join', 'Indiquez le nom du cabinet': 'Enter the practice name',
    'Les deux codes ne correspondent pas': 'The two codes do not match', 'Cabinet créé': 'Practice created',
    'Ce cabinet existe déjà : choisissez « Rejoindre ».': 'This practice already exists: choose “Join”.', 'Vouliez-vous dire :': 'Did you mean:',
    // Erreurs renvoyées par le serveur
    'Non connecté': 'Signed out', 'Vous êtes déjà rattaché à un cabinet': 'You already belong to a practice',
    'Nom du cabinet trop court (3 caractères minimum)': 'Practice name too short (3 characters minimum)', 'Nom du cabinet trop long': 'Practice name too long',
    'Le code doit comporter exactement 6 chiffres': 'The code must have exactly 6 digits',
    'Ce cabinet existe déjà : choisissez « Rejoindre » et saisissez son code': 'This practice already exists: choose “Join” and enter its code',
    "Trop d'essais incorrects : réessayez dans 15 minutes": 'Too many incorrect attempts: try again in 15 minutes',
    "Trop d'essais sur ce cabinet : réessayez dans 15 minutes": 'Too many attempts on this practice: try again in 15 minutes',
    'Nom de cabinet ou code incorrect': 'Incorrect practice name or code', "Réservé à l'administrateur du cabinet": 'Reserved for the practice administrator',
    'Rôle inconnu': 'Unknown role', 'Membre introuvable': 'Member not found', 'Le cabinet doit garder au moins un administrateur': 'The practice must keep at least one administrator',
    'Utilisez « Quitter le cabinet »': 'Use “Leave the practice”', "Nommez d'abord un autre administrateur du cabinet": 'First appoint another practice administrator',
    'Un autre cabinet porte déjà ce nom': 'Another practice already has this name', 'Action inconnue': 'Unknown action',
    // Divers
    'Chargement…': 'Loading…', 'Exporter': 'Export',
    'StockDent — alertes': 'StockDent — alerts', 'StockDent — bases produits': 'StockDent — product databases',
  };

  // ---------- Phrases avec nombres, noms ou dates ----------
  const t = s => tr(s);
  const P = [
    [/^Tout \((\d+)\)$/, (m, n) => `All (${n})`],
    [/^(.+) \((\d+)\)$/, (m, a, n) => { const x = tr(a); return x !== a ? `${x} (${n})` : null; }],
    [/^Essai gratuit : (\d+) jours? restants? \(jusqu'au (.+)\)$/, (m, n, d) => `Free trial: ${n} day${n > 1 ? 's' : ''} left (until ${d})`],
    [/^Essai gratuit jusqu'au (.+)$/, (m, d) => `Free trial until ${d}`],
    [/^Abonnement actif jusqu'au (.+)$/, (m, d) => `Active subscription until ${d}`],
    [/^Cabinet : (.+)$/, (m, n) => `Practice: ${n}`],
    [/^Connecté : (\S+?)\. (.+)$/, (m, e, r) => `Signed in: ${e}. ${t(r)}`],
    [/^Connecté : (.+)$/, (m, e) => `Signed in: ${e}`],
    [/^(\d+) utilisateur\(s\)\. Pour ajouter quelqu'un : il crée son compte dans l'appli, choisit « Rejoindre un cabinet » et saisit le nom du cabinet et son code\.$/,
      (m, n) => `${n} user(s). To add someone: they create an account in the app, choose “Join a practice” and enter the practice name and its code.`],
    [/^(\d+) référence\(s\)\. Les noms trouvés automatiquement y sont mémorisés\. (.+)$/,
      (m, n) => `${n} reference(s). Names found automatically are saved here. Import a supplier list (Excel, CSV or PDF with barcodes and descriptions) so products are recognised from the first scan.`],
    [/^(\d+) référence\(s\) importée\(s\)$/, (m, n) => `${n} reference(s) imported`],
    [/^référence\(s\) valides(?:, (\d+) ligne\(s\) ignorée\(s\) \(sans code ou sans nom\))?$/, (m, n) => `valid reference(s)${n ? `, ${n} row(s) skipped (no code or no name)` : ''}`],
    [/^(\d+) ligne\(s\)\. Vérifiez les colonnes :$/, (m, n) => `${n} row(s). Check the columns:`],
    [/^(.+) \(vous\)$/, (m, n) => `${n} (you)`],
    [/^Revenu mensuel : (.+) €$/, (m, v) => `Monthly revenue: €${v}`],
    [/^(\d+) cabinet\(s\) payant\(s\) × (\d+) €$/, (m, n, p) => `${n} paying practice(s) × €${p}`],
    [/^potentiel si tous les essais convertissent : (.+) € \(hors commission Google\)$/, (m, v) => `potential if all trials convert: €${v} (before Google's fee)`],
    [/^créé le (.+)$/, (m, d) => `created ${d}`],
    [/^(\d+) produit\(s\)$/, (m, n) => `${n} product(s)`],
    [/^(\d+) mouvement\(s\) sur 30 j$/, (m, n) => `${n} movement(s) in 30 d`],
    [/^dernière activité (.+)$/, (m, d) => `last activity ${d}`],
    [/^dernière connexion (.+)$/, (m, d) => `last sign-in ${d}`],
    [/^Mis à jour le (.+)$/, (m, d) => `Updated ${d}`],
    [/^Vérifié à (.+)$/, (m, d) => `Checked at ${d}`],
    [/^erreur (\d+)$/, (m, c) => `error ${c}`],
    [/^(.+) pour « (.+) » \?$/, (m, a, n) => `${t(a)} for “${n}”?`],
    [/^Quitter le cabinet « (.+) » \?$/, (m, n) => `Leave the practice “${n}”?`],
    [/^Renommer le cabinet en « (.+) » \?$/, (m, n) => `Rename the practice to “${n}”?`],
    [/^Supprimer « (.+) » et tout son stock \?$/, (m, n) => `Delete “${n}” and all its stock?`],
    [/^Retirer (.+) du cabinet \?$/, (m, n) => `Remove ${n} from the practice?`],
    [/^Bienvenue dans (.+)$/, (m, n) => `Welcome to ${n}`],
    [/^＋(\d+) (.+) \(stock : (\d+)\)$/, (m, q, n, s) => `＋${q} ${n} (stock: ${s})`],
    [/^reste (\d+)( \(stock insuffisant\))?( ⚠️)?$/, (m, n, low, w) => `${n} left${low ? ' (not enough stock)' : ''}${w || ''}`],
    [/^exp\. (\S+)(?: \((?:J-(\d+)|(périmé))\))?$/, (m, d, j, p) => `exp. ${d}${j ? ` (D-${j})` : p ? ' (expired)' : ''}`],
    [/^périmé depuis le (.+)$/, (m, d) => `expired since ${d}`],
    [/^(\d+) ex\.$/, (m, n) => `${n} pcs`],
    [/^J-(\d+)$/, (m, n) => `D-${n}`],
    [/^Périment sous (\d+) jours$/, (m, n) => `Expiring within ${n} days`],
    [/^À réapprovisionner \(rupture prévue sous (\d+) jours\)$/, (m, n) => `To restock (expected to run out within ${n} days)`],
    [/^(\d+) à réapprovisionner$/, (m, n) => `${n} to restock`],
    [/^Plus que (\d+) exemplaires? \(seuil (\d+)\)$/, (m, n, s) => `Only ${n} left (threshold ${s})`],
    [/^total (\d+)$/, (m, n) => `total ${n}`],
    [/^Lot scanné : (.+)$/, (m, l) => `Scanned lot: ${l}`],
    [/^Base commune StockDent \((\d+) cabinets\)$/, (m, n) => `StockDent shared database (${n} practices)`],
    [/^([\d\s ,.\u202f]+) produits?$/, (m, n) => `${n.trim()} product${n.trim() === '1' ? '' : 's'}`],
    [/^🏷️ Classer automatiquement \((\d+) sans catégorie\)$/, (m, n) => `🏷️ Auto-categorise (${n} uncategorised)`],
    [/^(\d+) produit\(s\) classé\(s\)$/, (m, n) => `${n} product(s) categorised`],
    [/^(\d+) produit\(s\) peuvent être classés automatiquement(?: \((\d+) resteront à classer à la main\))?\. Continuer \?$/, (m, n, k) => `${n} product(s) can be categorised automatically${k ? ` (${k} will need a manual category)` : ''}. Continue?`],
    [/^Lot (.+?)(?: · exp\. (.+))? noté : scannez maintenant l'autre code-barres \(code produit\)$/, (m, l, e) => `Lot ${l}${e ? ' · exp. ' + e : ''} saved: now scan the other barcode (product code)`],
    [/^(\d+) prix enregistrés? · valeur du stock : (.+)$/, (m, n, v) => `${n} price${n === '1' ? '' : 's'} saved · stock value: ${v}`],
    [/^(\d+) prix récupérés? automatiquement$/, (m, n) => `${n} price${n === '1' ? '' : 's'} fetched automatically`],
    [/^Trouvé \((.+)\)$/, (m, s) => `Found (${t(s)})`],
    [/^réf\. (.+)$/, (m, r) => `ref. ${r}`],
    [/^lot (.+)$/, (m, l) => `lot ${l}`],
    [/^- (.+) \(reste (\d+)\)$/, (m, n, q) => `- ${n} (${q} left)`],
    [/^(\d+) lot\(s\) périmé\(s\)$/, (m, n) => `${n} expired lot(s)`],
    [/^(\d+) bientôt périmé\(s\)$/, (m, n) => `${n} expiring soon`],
    [/^(\d+) produit\(s\) en stock bas$/, (m, n) => `${n} product(s) low on stock`],
    [/^Envoyer (\d+) produits et (\d+) lots vers la base partagée \?$/, (m, a, b) => `Send ${a} products and ${b} lots to the shared database?`],
    [/^Vouliez-vous dire (.+) \?$/, (m, e) => `Did you mean ${e}?`],
    [/^OK = garder « (.+) »$/, (m, e) => `OK = keep “${e}”`],
    [/^Cabinets proches déjà inscrits : (.+)\. Votre cabinet y est peut-être déjà\.$/, (m, l) => `Similar practices already registered: ${l}. Your practice may already be there.`],
    [/^(Compte créé\.|Votre adresse n'est pas encore confirmée\.) Un e-mail a été envoyé à$/, (m, a) => `${t(a)} An email was sent to`],
    [/^Erreur : (.+)$/, (m, e) => `Error: ${t(e)}`],
    [/^⚠️ (.+)$/, (m, e) => `⚠️ ${t(e)}`],
    [/^Les bases (.+) ne répondent pas : (.+)$/, (m, l, r) => `The ${l.replace(' et ', ' and ')} databases are not responding: ${t(r)}`],
    [/^La base (.+) ne répond pas : (.+)$/, (m, b, r) => `The ${b} database is not responding: ${t(r)}`],
    [/^(\d+) ms$/, m => m],
  ];

  function tr(s) {
    if (LANG === 'fr' || s == null) return s;
    const str = String(s); const trim = str.trim(); if (!trim) return str;
    const lead = str.slice(0, str.indexOf(trim)), tail = str.slice(str.indexOf(trim) + trim.length);
    let out = D[trim];
    if (out == null) for (const [re, fn] of P) { const m = trim.match(re); if (m) { const r = fn(...m); if (r != null) { out = r; break; } } }
    if (out == null && trim.includes(' · ')) { const parts = trim.split(' · '); const tp = parts.map(x => tr(x)); if (tp.some((x, i) => x !== parts[i])) out = tp.join(' · '); }
    return out == null ? str : lead + out + tail;
  }
  const trLines = m => String(m).split('\n').map(tr).join('\n');
  window.tr = tr;

  if (LANG === 'fr') return;

  // ---------- Traduction de l'écran à la volée ----------
  const ATTRS = ['placeholder', 'title', 'aria-label'];
  function trEl(el) {
    for (const a of ATTRS) { const v = el.getAttribute && el.getAttribute(a); if (v) { const n = tr(v); if (n !== v) el.setAttribute(a, n); } }
  }
  function walk(root) {
    if (root.nodeType === 3) { if (root.parentElement?.closest('.notr')) return; const v = root.nodeValue, n = tr(v); if (n !== v) root.nodeValue = n; return; }
    if (root.nodeType !== 1 || root.nodeName === 'SCRIPT' || root.nodeName === 'STYLE') return;
    if (root.closest && root.closest('.notr')) return;   // contenu déjà rédigé dans les deux langues (aide)
    trEl(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: n => (n.nodeType === 1 && (n.nodeName === 'SCRIPT' || n.nodeName === 'STYLE' || n.nodeName === 'TEXTAREA' || n.nodeName === 'PRE' || n.classList.contains('notr'))) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    });
    let n; while ((n = w.nextNode())) { if (n.nodeType === 3) { const v = n.nodeValue, t2 = tr(v); if (t2 !== v) n.nodeValue = t2; } else trEl(n); }
  }
  const mo = new MutationObserver(ms => { for (const m of ms) {
    if (m.target.parentElement?.closest?.('.notr') || m.target.closest?.('.notr')) continue;
    if (m.type === 'characterData') { const v = m.target.nodeValue, n = tr(v); if (n !== v) m.target.nodeValue = n; }
    else if (m.type === 'attributes') trEl(m.target);
    else m.addedNodes.forEach(walk);
  } });
  const start = () => { walk(document.body); mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS }); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);

  // Boîtes de dialogue du navigateur
  const c0 = window.confirm.bind(window), a0 = window.alert.bind(window), p0 = window.prompt.bind(window);
  window.confirm = m => c0(trLines(m));
  window.alert = m => a0(trLines(m));
  window.prompt = (m, d) => p0(trLines(m), d);
})();
