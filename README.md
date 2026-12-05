# StockDent — stock du cabinet dentaire

Appli web installable (PWA) pour Android et iPhone :
- **Scan** en mode Entrée / Sortie (DataMatrix, QR, Code 128, Code 39, EAN) avec décodage UDI GS1 et HIBC : produit, lot, péremption.
- **Stock** par produit et par lot ; la sortie retire d'abord le lot qui périme le plus tôt.
- **Alertes** : périmés, péremption dans les 30 jours (réglable), stock ≤ seuil (1 par défaut, réglable par produit). Badge sur l'onglet + notification une fois par jour à l'ouverture.
- **Historique** des mouvements (qui, quand, quel lot), export CSV pour Excel.
- Produit inconnu : nom cherché automatiquement dans le catalogue du cabinet, puis dans EUDAMED (base européenne) et GUDID (FDA) via la fonction Supabase `lookup-udi`. Chaque nom trouvé est mémorisé dans le catalogue partagé.
- Import de catalogue fournisseur (Excel ou CSV : colonne code-barres + désignation, catégorie facultative) dans Réglages > Catalogue produits.

## 1. Mettre en ligne (GitHub Pages)
1. Créer un dépôt (ex. `stockdent-web`) et y déposer tout le contenu de ce dossier.
2. Settings > Pages > Source : *Deploy from a branch*, branche `main`, dossier `/ (root)`.
3. L'adresse `https://<compte>.github.io/stockdent-web/` est prête en 1 à 2 min (HTTPS, nécessaire pour la caméra).
4. Sur le téléphone : ouvrir l'adresse, puis *Ajouter à l'écran d'accueil* (Chrome : menu ⋮ ; iPhone : Safari > Partager).

Sans l'étape 2 ci-dessous, l'appli fonctionne déjà en **mode local** (données sur le téléphone uniquement).

## 2. Partager le stock entre téléphones (Supabase)
1. Créer un projet Supabase (offre gratuite suffisante).
2. *SQL Editor* > coller `schema.sql` > *Run*.
3. *SQL Editor* : coller puis exécuter `supabase/multicabinet.sql`.
4. *Authentication > Sign In / Providers* : laisser les inscriptions ouvertes (chaque personne crée son compte dans l'appli).
5. *Project Settings > API* : copier l'URL et la clé publique (anon / publishable).
6. Dans l'appli : Réglages > Partage > coller URL et clé > Enregistrer, puis créer son compte et créer / rejoindre son cabinet.
7. Si du stock a déjà été saisi en local : Réglages > « Envoyer les données locales vers Supabase ».

## Plusieurs cabinets (v1.2)
- Chaque utilisateur crée son compte dans l'appli, puis **crée** un cabinet (nom + code à 6 chiffres) ou **rejoint** un cabinet existant (nom exact + code).
- Chaque compte n'est rattaché qu'à un cabinet et ne voit que son stock, son catalogue et son historique (sécurité appliquée dans la base).
- L'administrateur (créateur) peut changer le code dans Réglages. 5 codes faux en 15 minutes bloquent l'utilisateur, 20 codes faux bloquent le cabinet (quart d'heure).
- Le premier cabinet créé récupère les données saisies avant la v1.2.
- Base : `supabase/multicabinet.sql` (après `schema.sql`). Fonction de recherche : `supabase/functions/lookup-udi`.
- Supabase > Authentication : autoriser les inscriptions (*Allow new users to sign up*) et, pour éviter l'e-mail de confirmation, désactiver *Confirm email*.

## Limites connues
- Les notifications apparaissent à l'ouverture de l'appli (pas d'envoi en arrière-plan sans serveur de push).
- Le lot et la péremption ne sont lus que s'ils sont encodés dans le code-barres ; sinon on les saisit à la main.
- Certains emballages HIBC ont deux codes (produit puis lot/date) : l'appli propose de scanner le second.
- Réglages > « Tester un code » montre comment un code est décodé.
