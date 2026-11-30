# StockDent — stock du cabinet dentaire

Appli web installable (PWA) pour Android et iPhone :
- **Scan** en mode Entrée / Sortie (DataMatrix, QR, Code 128, Code 39, EAN) avec décodage UDI GS1 et HIBC : produit, lot, péremption.
- **Stock** par produit et par lot ; la sortie retire d'abord le lot qui périme le plus tôt.
- **Alertes** : périmés, péremption dans les 30 jours (réglable), stock ≤ seuil (1 par défaut, réglable par produit). Badge sur l'onglet + notification une fois par jour à l'ouverture.
- **Historique** des mouvements (qui, quand, quel lot), export CSV pour Excel.
- Produit inconnu : nom proposé automatiquement s'il existe dans la base publique FDA (GUDID), sinon saisie manuelle une seule fois.

## 1. Mettre en ligne (GitHub Pages)
1. Créer un dépôt (ex. `stockdent-web`) et y déposer tout le contenu de ce dossier.
2. Settings > Pages > Source : *Deploy from a branch*, branche `main`, dossier `/ (root)`.
3. L'adresse `https://<compte>.github.io/stockdent-web/` est prête en 1 à 2 min (HTTPS, nécessaire pour la caméra).
4. Sur le téléphone : ouvrir l'adresse, puis *Ajouter à l'écran d'accueil* (Chrome : menu ⋮ ; iPhone : Safari > Partager).

Sans l'étape 2 ci-dessous, l'appli fonctionne déjà en **mode local** (données sur le téléphone uniquement).

## 2. Partager le stock entre téléphones (Supabase)
1. Créer un projet Supabase (offre gratuite suffisante).
2. *SQL Editor* > coller `schema.sql` > *Run*.
3. *Authentication > Users > Add user* : créer le compte du cabinet (ou un par personne), avec « Auto Confirm ».
4. **Important** : *Authentication > Sign In / Providers* > désactiver *Allow new users to sign up*, pour que personne d'autre ne puisse créer de compte.
5. *Project Settings > API* : copier l'URL et la clé publique (anon / publishable).
6. Dans l'appli : Réglages > Partage > coller URL et clé > Enregistrer, puis se connecter.
7. Si du stock a déjà été saisi en local : Réglages > « Envoyer les données locales vers Supabase ».

## Limites connues
- Les notifications apparaissent à l'ouverture de l'appli (pas d'envoi en arrière-plan sans serveur de push).
- Le lot et la péremption ne sont lus que s'ils sont encodés dans le code-barres ; sinon on les saisit à la main.
- Certains emballages HIBC ont deux codes (produit puis lot/date) : l'appli propose de scanner le second.
- Réglages > « Tester un code » montre comment un code est décodé.
