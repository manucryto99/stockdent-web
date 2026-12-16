/* StockDent — aide intégrée (bouton « ? »), rédigée en français et en anglais */
(function (root) {
  'use strict';
  const H = {
    fr: {
      title: 'Aide StockDent',
      intro: 'StockDent tient le stock de matériel du cabinet à jour en scannant les codes des emballages, et prévient avant que les produits ne périment ou ne manquent.',
      sections: [
        ['🚀 Premiers pas', [
          'Créez votre compte avec votre e-mail, puis confirmez-le avec le code reçu par e-mail.',
          '<b>Créer un cabinet</b> : choisissez un nom et un code à 6 chiffres. Vous en devenez l\'administrateur. Chaque nouveau cabinet bénéficie de 14 jours d\'essai.',
          '<b>Rejoindre un cabinet</b> : choisissez-le dans la liste (si le cabinet y est affiché) ou tapez son nom, puis saisissez son code à 6 chiffres que l\'administrateur vous a donné.',
          'Tous les membres d\'un cabinet partagent le même stock, en temps réel, sur tous leurs téléphones.',
        ]],
        ['📷 Scanner un produit', [
          'Choisissez <b>＋ Entrée en stock</b> quand le matériel arrive, ou <b>－ Sortie</b> quand vous l\'utilisez. Vous pouvez aussi changer de mode dans la fenêtre du produit.',
          'Appuyez sur « Démarrer la caméra » et visez le code : QR code, DataMatrix (petit carré) ou code-barres. Le téléphone vibre quand le code est lu.',
          'Les codes UDI (GS1 et HIBC) contiennent souvent le lot et la date de péremption : ils sont remplis automatiquement.',
          'Certaines étiquettes HIBC ont deux codes-barres (produit, puis lot et date) : scannez-les l\'un après l\'autre, dans n\'importe quel ordre.',
          'Une douchette USB ou Bluetooth fonctionne aussi : cliquez dans le champ « saisir / coller un code » et scannez.',
          'Astuce : pour un code-barres long, tenez le téléphone à l\'horizontale et à 10–15 cm. Un écran qui affiche un code doit être bien lumineux.',
        ]],
        ['🔎 Nom automatique du produit', [
          'Au premier scan d\'un nouveau produit, StockDent cherche son nom tout seul (le sablier ⏳ indique la recherche en cours) :',
          '1. dans le catalogue de votre cabinet ; 2. dans les noms officiels déjà connus ; 3. dans les bases officielles EUDAMED (Europe) et FDA (États-Unis) ; 4. dans la base commune alimentée par les cabinets StockDent.',
          'Si rien n\'est trouvé, saisissez le nom une seule fois : il sera reconnu aux scans suivants, et proposé aux autres cabinets pour le même code.',
          'Vous pouvez toujours corriger le nom proposé avant de valider.',
        ]],
        ['🏷️ Catégories', [
          'Une catégorie est suggérée automatiquement d\'après le nom (✨ suggérée) : composites, endodontie, anesthésie, implantologie, consommables…',
          'Changez-la dans la liste si besoin, ou choisissez « ➕ Nouvelle catégorie… » pour créer la vôtre.',
          'Dans l\'onglet Stock, le bouton « 🏷️ Classer automatiquement » range d\'un coup les produits encore sans catégorie.',
        ]],
        ['📦 Stock', [
          'L\'onglet Stock liste les produits par catégorie avec la quantité totale. Touchez un produit pour voir ses lots, leurs dates et les quantités.',
          'Dans la fiche produit : modifiez le nom, la catégorie, le seuil d\'alerte, ajoutez ou retirez des exemplaires à la main, ou supprimez le produit.',
          'Un produit sans code (gants, gobelets…) s\'ajoute avec le bouton ＋ de l\'onglet Stock.',
          'Prix : StockDent les récupère automatiquement depuis le catalogue fournisseur que vous importez (Excel, CSV ou PDF avec une colonne prix), depuis le prix de référence constaté dans d\'autres cabinets, ou à défaut depuis les offres trouvées en ligne (prix web indicatif, marqué 🔎, à vérifier). Dans la fiche d\'un produit, « 🔎 Chercher le prix en ligne » affiche les offres trouvées. Vous pouvez toujours saisir ou corriger un prix à la main ; votre prix est alors prioritaire.',
          'Réapprovisionnement : StockDent calcule la consommation moyenne de chaque produit sur les 90 derniers jours (il faut au moins 14 jours de recul et 2 sorties). Si le stock ne couvre plus que 30 jours de consommation, le produit apparaît dans « À réapprovisionner », avant même d\'atteindre le seuil d\'alerte. Ces durées se règlent dans Réglages.',
          'Liste de commande (onglet Alertes, 🛒) : les produits en stock bas ou à réapprovisionner, regroupés par fournisseur, avec une quantité suggérée (60 jours de consommation par défaut, modifiable) et un montant estimatif. Envoyez-la par e-mail au fournisseur, copiez-la ou exportez-la en CSV. Le fournisseur se renseigne dans la fiche du produit, à l\'import d\'un catalogue, en masse (🏷️ Attribuer les fournisseurs, par fabricant) ou automatiquement à la réception : dans l\'onglet Scanner en mode Entrée, indiquez « Livraison de … » et chaque produit scanné y est rattaché, jusqu\'à la fermeture de l\'appli. Le code-barres indique le fabricant, jamais le distributeur. Pour chaque fournisseur : 🌐 ouvre son site (adresse réglée dans Réglages → Fournisseurs) en copiant la liste, 🔎 cherche un produit sur ce site, ✅ passe les produits « en commande » : ils ne sont plus proposés jusqu\'à ce que la livraison soit scannée en entrée.',
          'Avec les prix, StockDent calcule la valeur du stock, par catégorie, et la valeur des produits périmés.',
          'En sortie, StockDent retire d\'abord le lot qui périme le plus tôt.',
          'Le filtre « À surveiller » n\'affiche que les produits en alerte.',
        ]],
        ['🔔 Alertes', [
          '<b>Périmés</b> : lots dont la date est dépassée, à retirer.',
          '<b>Bientôt périmés</b> : lots qui périment dans les 30 jours (délai réglable dans Réglages).',
          '<b>Stock bas</b> : produits dont la quantité est inférieure ou égale au seuil « Alerte si stock ≤ » (1 par défaut). Mettez 0 pour ne jamais être alerté sur un produit.',
          '« Copier la liste à commander » prépare une liste prête à coller dans un e-mail ou un SMS au fournisseur.',
          'Le graphique « Évolution des alertes » montre, jour après jour, si les périmés et les manques diminuent. Un relevé est enregistré chaque soir.',
          'Activez les notifications dans Réglages : un résumé des alertes s\'affiche une fois par jour à l\'ouverture de l\'appli.',
        ]],
        ['🕘 Historique', [
          'Chaque entrée et sortie est enregistrée avec la date, le lot, la quantité et le prénom de la personne. Renseignez votre prénom dans Réglages.',
        ]],
        ['👥 Cabinet et équipe', [
          'L\'<b>administrateur</b> peut renommer le cabinet, changer son code, afficher ou non le cabinet dans la liste publique, gérer l\'équipe (nommer un autre administrateur, retirer un membre).',
          'Les <b>membres</b> utilisent le stock normalement.',
          'Pour inviter quelqu\'un : donnez-lui le nom du cabinet et son code à 6 chiffres. Changez le code si une personne quitte le cabinet.',
        ]],
        ['📄 Importer un catalogue', [
          'Réglages › Catalogue produits : importez un fichier Excel, CSV ou PDF de votre fournisseur contenant les codes et les noms. Les noms seront reconnus dès le premier scan.',
        ]],
        ['⚙️ Réglages et compte', [
          'Langue français / anglais : bouton EN / FR en haut de l\'écran, ou dans Réglages.',
          '« Bases de données produits » indique si les bases officielles répondent, et combien de produits contient la base commune.',
          'Export Excel : récupérez tout votre stock à tout moment.',
          'Mot de passe oublié : sur l\'écran de connexion, un code de réinitialisation vous est envoyé par e-mail.',
          'Quitter le cabinet ou supprimer votre compte : Réglages › Mon compte.',
        ]],
        ['❓ Questions fréquentes', [
          '<b>Le code ne se lit pas ?</b> Nettoyez l\'objectif, éclairez l\'étiquette, reculez un peu, ou tapez le code à la main.',
          '<b>« Lot … noté : scannez maintenant l\'autre code-barres »</b> : l\'étiquette a deux codes-barres ; scannez aussi celui du produit.',
          '<b>Le nom proposé est faux ?</b> Corrigez-le avant de valider : votre nom sera prioritaire dans votre cabinet.',
          '<b>Je ne vois pas la dernière version ?</b> Fermez complètement l\'appli puis rouvrez-la ; le numéro de version est affiché en haut à droite.',
          '<b>Données de patients</b> : StockDent n\'est pas prévu pour cela, n\'en saisissez jamais.',
        ]],
      ],
      contact: 'Une question, une idée, un problème ? Écrivez à',
      legal: 'Mentions légales, confidentialité et conditions d\'utilisation',
      close: 'Fermer',
    },
    en: {
      title: 'StockDent help',
      intro: 'StockDent keeps your practice\'s supply stock up to date by scanning the codes on packaging, and warns you before products expire or run out.',
      sections: [
        ['🚀 Getting started', [
          'Create your account with your e-mail, then confirm it with the code you receive by e-mail.',
          '<b>Create a practice</b>: choose a name and a 6-digit code. You become its administrator. Every new practice gets a 14-day trial.',
          '<b>Join a practice</b>: pick it from the list (if the practice is listed) or type its name, then enter the 6-digit code given by the administrator.',
          'All members of a practice share the same stock, in real time, on all their phones.',
        ]],
        ['📷 Scanning a product', [
          'Choose <b>＋ Stock in</b> when supplies arrive, or <b>－ Stock out</b> when you use them. You can also switch mode in the product window.',
          'Tap "Start camera" and aim at the code: QR code, DataMatrix (small square) or barcode. The phone vibrates when the code is read.',
          'UDI codes (GS1 and HIBC) often contain the lot and expiry date: they are filled in automatically.',
          'Some HIBC labels have two barcodes (product, then lot and date): scan them one after the other, in any order.',
          'A USB or Bluetooth handheld scanner also works: tap the "enter / paste a code" field and scan.',
          'Tip: for a long barcode, hold the phone horizontally at 10–15 cm. A screen showing a code must be bright.',
        ]],
        ['🔎 Automatic product name', [
          'The first time a new product is scanned, StockDent looks up its name (the ⏳ hourglass shows the search in progress):',
          '1. in your practice\'s catalogue; 2. in official names already known; 3. in the official EUDAMED (Europe) and FDA (United States) databases; 4. in the shared database built by StockDent practices.',
          'If nothing is found, type the name once: it will be recognised on later scans and suggested to other practices for the same code.',
          'You can always correct the suggested name before saving.',
        ]],
        ['🏷️ Categories', [
          'A category is suggested automatically from the name (✨ suggested): composites, endodontics, anaesthesia, implants, consumables…',
          'Change it in the list if needed, or choose "➕ New category…" to create your own.',
          'In the Stock tab, the "🏷️ Auto-categorise" button sorts all uncategorised products at once.',
        ]],
        ['📦 Stock', [
          'The Stock tab lists products by category with the total quantity. Tap a product to see its lots, dates and quantities.',
          'In the product sheet: edit the name, category and alert threshold, add or remove items by hand, or delete the product.',
          'A product without a code (gloves, cups…) is added with the ＋ button in the Stock tab.',
          'Prices: StockDent fetches them automatically from the supplier catalogue you import (Excel, CSV or PDF with a price column), from the reference price seen in other practices, or failing that from offers found online (indicative web price, marked 🔎, to be checked). In a product sheet, “🔎 Search the price online” shows the offers found. You can always enter or correct a price by hand; your price then takes priority.',
          'Restocking: StockDent works out each product\'s average use over the last 90 days (it needs at least 14 days of history and 2 removals). When the stock covers less than 30 days of use, the product shows under “To restock”, even before it reaches its alert threshold. You can change these durations in Settings.',
          'Order list (Alerts tab, 🛒): products with low stock or to restock, grouped by supplier, with a suggested quantity (60 days of use by default, editable) and an estimated amount. Email it to the supplier, copy it or export it as CSV. Set the supplier in the product sheet, when importing a catalogue, in bulk (🏷️ Assign suppliers, by manufacturer) or automatically on delivery: in the Scan tab in Stock-in mode, fill in “Delivery from …” and every product scanned is linked to it until you close the app. Barcodes give the manufacturer, never the distributor. For each supplier: 🌐 opens its website (set in Settings → Suppliers) and copies the list, 🔎 searches a product on that website, ✅ marks products as “on order”: they are no longer suggested until the delivery is scanned in.',
          'With prices, StockDent calculates the stock value, per category, and the value of expired items.',
          'When taking stock out, StockDent removes the lot that expires first.',
          'The "To watch" filter shows only products with an alert.',
        ]],
        ['🔔 Alerts', [
          '<b>Expired</b>: lots past their date, to be removed.',
          '<b>Expiring soon</b>: lots expiring within 30 days (adjustable in Settings).',
          '<b>Low stock</b>: products whose quantity is at or below the "Alert if stock ≤" threshold (1 by default). Set 0 to never be alerted for a product.',
          '"Copy the order list" prepares a list ready to paste into an e-mail or text to your supplier.',
          'The "Alert trends" chart shows, day after day, whether expired items and shortages are going down. One point is saved every evening.',
          'Turn on notifications in Settings: an alert summary is shown once a day when you open the app.',
        ]],
        ['🕘 History', [
          'Every stock in and out is recorded with the date, lot, quantity and the person\'s first name. Enter your first name in Settings.',
        ]],
        ['👥 Practice and team', [
          'The <b>administrator</b> can rename the practice, change its code, show or hide it in the public list, and manage the team (appoint another administrator, remove a member).',
          '<b>Members</b> use the stock normally.',
          'To invite someone: give them the practice name and its 6-digit code. Change the code when someone leaves.',
        ]],
        ['📄 Importing a catalogue', [
          'Settings › Product catalogue: import an Excel, CSV or PDF file from your supplier with codes and names. Names will be recognised from the first scan.',
        ]],
        ['⚙️ Settings and account', [
          'French / English: EN / FR button at the top of the screen, or in Settings.',
          '"Product databases" shows whether the official databases respond, and how many products the shared database holds.',
          'Excel export: download your whole stock at any time.',
          'Forgotten password: on the sign-in screen, a reset code is sent to you by e-mail.',
          'Leave the practice or delete your account: Settings › My account.',
        ]],
        ['❓ FAQ', [
          '<b>The code won\'t read?</b> Clean the lens, light the label, step back a little, or type the code by hand.',
          '<b>"Lot … saved: now scan the other barcode"</b>: the label has two barcodes; also scan the product one.',
          '<b>The suggested name is wrong?</b> Correct it before saving: your name takes priority in your practice.',
          '<b>Not seeing the latest version?</b> Fully close the app and reopen it; the version number is shown at the top right.',
          '<b>Patient data</b>: StockDent is not designed for it, never enter any.',
        ]],
      ],
      contact: 'A question, an idea, a problem? Write to',
      legal: 'Legal notice, privacy and terms of use (in French)',
      close: 'Close',
    },
  };
  root.StockHelp = H;
})(typeof window !== 'undefined' ? window : globalThis);
