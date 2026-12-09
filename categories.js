/* StockDent — catégories de produits et suggestion automatique à partir du nom (FR + EN) */
(function (root) {
  'use strict';
  // Ordre = priorité : la première catégorie dont un mot-clé apparaît dans le nom l'emporte
  const RULES = [
    ['Composites & restauration', /(amalgam|septalloy|dispersalloy)/],
    ['Orthodontie', /\b(bracket|archwire|arc (niti|acier)|buccal tube|molar band|bague molaire|ligature|elastique ortho|aligner|gouttiere d'alignement|orthodont|niti|roth|mbt)\b/],
    ['Chirurgie & implantologie', /\b(implant|abutment|pilier|healing|vis de cicatrisation|analog|analogue|osseo|ankylos|xive|friadent|astra tech|straumann|nobel|bone|os |substitut osseux|membrane|sinus|suture|fil de suture|scalpel|lame de bistouri|bistouri|elevator|elevateur|syndesmotome|davier|forceps?|extraction|surgical|chirurg)/],
    ['Prothèse & CFAO', /(zircon|e\.?max|\bcad\b|cad\/cam|cfao|cerec|\bbloc|blocs\b|\bpmma\b|crown|couronne|bridge|denture|dentier|artificial teeth|resin teeth|acrylic teeth|dents? (anterieures|posterieures|artificielles)|anteriors|posteriors|vitapan|vita yz|porcelain|porcelaine|ceramique|ceramic|stain|opaquer|glaze|cerasmart|enamic|press\b|ips |lithium disilicate|alliage|alloy|wax|cire|modele|platre|plaster)/],
    ['Endodontie', /(endo|\bfiles?\b|\blimes?\b|reamer|protaper|reciproc|waveone|hyflex|gutta|obturation|sealer|ciment canalaire|paper points?|pointes? papier|hypochlorite|edta|citric|chlorhexidine 2|irrigation|calcium hydroxide|hydroxyde de calcium|mta|biodentine|apex)/],
    ['Anesthésie', /(needle|aiguille|carpule|cartouche d'anesth|anesthe|articaine|lidocaine|mepivacaine|septanest|scandonest|ubistesin|safety plus|seringue d'anesth|intralig)/],
    ['Empreintes', /(impression|empreinte|alginate|silicone|polyether|vinyl ?polysiloxane|\bvps\b|porte-empreinte|\btray\b|bite registration|occlusal registration|mordu)/],
    ['Adhésifs & mordançage', /(adhesi|\bbond\b|bonding|etch|mordan|acide phosphorique|phosphoric|primer|self-etch|universal bond|optibond|clearfil se|scotchbond|g-premio|futurabond)/],
    ['Ciments & scellement', /(cement|ciment|luting|scellement|relyx|temp ?bond|provisoire|temporary|opal band|fuji (i|plus)|ketac cem|panavia|variolink|maxcem)/],
    ['Composites & restauration', /(composite|\bflow\b|flowable|bulk ?fill|filtek|charisma|venus|amelogen|transcend|tetric|gradia|essentia|ceram\.?x|spectra|admira|grandio|estelite|harmonize|majesty|g-aenial|beautifil|ionomer|ionomere|verre ionomere|compomer|amalgam|septalloy|restorative|restauration|tooth shade|teinte|matrix|matrice|wedge|coin|tofflemire|strip|bande matrice|cavity liner|fond de cavite)/],
    ['Prophylaxie & blanchiment', /(prophy|fil dentaire|floss|interdentaire|polishing paste|pate prophylactique|pate a polir|fluor|vernis|varnish|cervitec|duraphat|sealant|scellement de sillons|whitening|blanchiment|bleaching|opalescence|desensiti|ultraez|gluma|air ?flow|bicarbonate|ultrasonic insert|insert detartrage|scaler tip)/],
    ['Instruments rotatifs', /(\bburs?\b|fraise|diamond|diamant|carbide|carbure|tungsten|\bfg\b|\bca\b|contre-angle|polissoir|polisher|disque a polir|polishing disc|cupule|brossette)/],
    ['Instruments', /(curette|excavat|sonde|miroir|mirror|precelle|pince|pliers|spatule|spatula|fouloir|condenseur|plugger|\bscaler\b|detartreur|retractor|ecarteur|cheek|porte-matrice|instrument)/],
    ['Consommables à usage unique', /(gant|glove|nitrile|latex|masque|mask|gobelet|\bcups?\b|bavoir|\bbib\b|pompe a salive|saliva ejector|aspiration|canule|compresse|gauze|coton|cotton|rouleaux?|champ|drape|embout|\btips?\b|microbrush|applicat|digue|dam|blouse|charlotte|surchaussure|housse|film protecteur|barrier)/],
    ['Hygiène & désinfection', /(desinfect|disinfect|lingette|wipes?|steril|autoclave|sachet|pouch|nettoyant|cleaner|detergent|hydroalcool|savon|soap|aspiration cleaner|bacterio)/],
    ['Radiologie', /(x-ray|rayon x|radio|capteur|sensor|phosphor|ecran plaque|film dentaire|positionneur|rinn)/],
    ['Équipement & petit matériel', /(lamp|lampe|curing light|photopolym|valo|handpiece|piece a main|turbine|moteur|motor|appareil|device|batterie|battery|ultrasons?|unit\b|fauteuil)/],
  ];
  const LIST = [...new Set(RULES.map(r => r[0]))].sort((a, b) => a.localeCompare(b, 'fr'));
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[®™]/g, '');
  function suggest(name, manufacturer) {
    const t = ' ' + norm(name) + ' ' + norm(manufacturer) + ' ';
    if (!t.trim()) return null;
    for (const [cat, re] of RULES) if (re.test(t)) return cat;
    return null;
  }
  const api = { LIST, suggest };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.StockCats = api;
})(typeof window !== 'undefined' ? window : globalThis);
