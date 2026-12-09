# Asteria — roadmap de développement

## Règle de pilotage

L'objectif prioritaire est un **MVP jouable de bout en bout**, pas la perfection isolée de chaque sous-système.

- Chaque jalon doit produire une capacité exécutable et vérifiable dans le jeu.
- On privilégie les tranches verticales : données, règles, tests et interface d'une fonctionnalité avancent ensemble.
- Une approximation cohérente est acceptable pour le MVP si elle respecte les contrats de données et peut être remplacée sans réécrire les systèmes voisins.
- Une amélioration non bloquante est reportée dans « Après le MVP ». Elle ne retarde pas le jalon en cours.
- Les tests protègent les invariants et les interactions entre systèmes ; ils ne doivent pas devenir une quête de perfection sans bénéfice joueur.
- Le moteur reste autoritaire, déterministe autant que possible et jouable sans fournisseur LLM.

## Définition du MVP jouable

Un joueur doit pouvoir :
1. créer une nouvelle partie dans un monde fictif généré et persistant ;
2. incarner un acteur politique individuel disposant d'une fonction et d'une influence initiales dans un État ;
3. consulter la carte, les territoires, les institutions, la population, l'économie et les rapports ;
4. donner des ordres et proposer des politiques, avec validation et conséquences calculées par le moteur ;
5. faire avancer ou mettre en pause le temps, tandis que les autres États et acteurs prennent leurs propres décisions ;
6. vivre une boucle politique crédible : gouverner, financer, recruter, négocier, gérer les oppositions et les crises, avec possibilité de perdre le pouvoir ;
7. observer les conséquences, événements et réactions des autres acteurs ;
8. sauvegarder, quitter et reprendre exactement la même partie.

Le MVP doit contenir une version simple mais fonctionnelle des domaines qui donnent son identité à Asteria : géopolitique, politique intérieure, démographie, économie, diplomatie, sécurité/conflit et décisions d'acteurs autonomes. Les systèmes avancés seront approfondis après cette première boucle jouable.

---

## Phase 0 — socle technique et géographique (socle suffisant pour le MVP)

**But :** disposer d'un monde déterministe suffisant pour commencer la simulation, sans chercher à terminer la géologie avant le gameplay.

- [x] Structure du monorepo et séparation initiale des domaines.
- [x] Générateur pseudo-aléatoire déterministe avec état.
- [x] Première génération géographique reproductible.
- [x] Plaques tectoniques et classes d'interactions de premier ordre.
- [x] Champs de croûte indépendants de la géométrie des plaques.
- [x] Relief régional permettant des terres émergées et des croûtes submergées.
- [x] Diagnostics quantitatifs initiaux.
- [x] Données physiques minimales disponibles : altitude et climat dans les cellules ; eau douce et aptitude agricole dérivées pour la population initiale.
- [ ] Versionner la configuration et les données générées dans les sauvegardes (pris en charge avec le système de sauvegarde, Phase 2).

**Critère de sortie :** un seed génère un monde stable, indexable et persistant, avec suffisamment d'informations pour placer des populations, des ressources et des États.

**Explicitement reporté :** simulation tectonique dans le temps, géologie physiquement détaillée, hotspots, érosion réaliste, hydrologie scientifique complète, optimisation de la topologie sphérique. La grille actuelle reste une représentation MVP ; son remplacement devra respecter une interface spatiale stable.

## Phase 1 — monde habité et carte politique (en cours)

**But :** transformer la carte physique en un monde où il est possible de jouer.

- [x] Définir les contrats spatiaux stables : cellule/zone, voisinage, surface, position, territoire.
- [x] Générer des régions habitables, ressources initiales et corridors de déplacement (potentiels relatifs et chemins terrestres MVP).
- [x] Générer des établissements, des capitales et une population initiale déterministes.
- [x] Générer plusieurs États et répartir les cellules terrestres en territoires.
- [x] Représenter séparément souveraineté, administration et contrôle effectif (valeurs initiales identiques).
- [x] Générer des régimes, profils initiaux des institutions et jalons historiques synthétiques déterministes.
- [x] Ajouter la présence militaire comme couche distincte (effectifs, réserves, formations, préparation et cohésion initiales).
- [x] Générer des communautés culturelles et groupes linguistiques déterministes, géographiques et transfrontaliers, sans stéréotypes automatiques.
- [x] Exporter une carte politique initiale avec territoires souverains, capitales, villes et légende des États.
- [x] Construire une première carte stratégique navigable avec sélection des territoires et fiches d’État consultables (interface navigateur responsive initiale).

**Critère de sortie :** nouvelle partie = monde peuplé avec plusieurs États autonomes, capitales, territoires et données consultables.

## Phase 2 — moteur temporel, événements et sauvegardes

**But :** rendre le monde vivant et techniquement fiable.

- [x] Horloge de simulation, pause, reprise et vitesses contrôlées (1×, 2×, 4×, 8×).
- [x] Première cadence mensuelle pour les budgets publics et annuelle pour la démographie ; les cadences politique et stratégique restent à brancher avec ces systèmes.
- [x] File d'événements datés et déclenchement des événements/ordres à échéance (socle générique).
- [x] État du générateur pseudo-aléatoire inclus dans le runtime et le format de sauvegarde.
- [x] Journal chronologique des jalons temporels et événements traités (les explications métier viendront avec chaque système).
- [x] Sauvegarde/chargement versionné du monde, de la population, de l'horloge, de la file d'événements et du journal ; autosauvegarde navigateur.
- [x] Tests de reproductibilité et de reprise : même sauvegarde + même progression = même état.

**Critère de sortie :** une partie avance dans le temps, peut être interrompue et reprise sans perdre ni réinitialiser son état.

## Phase 3 — population, société et institutions

**But :** faire émerger les contraintes humaines et politiques.

- [x] Première évolution démographique annuelle par État, répartie dans les établissements (croissance naturelle agrégée MVP).
- [ ] Population par groupes/cohortes avec natalité, mortalité et migration simplifiées.
- [ ] Emploi, revenus, niveau de vie, santé et éducation sous forme de variables jouables.
- [x] Premiers groupes d’intérêt organisés par État : poids politique, préférence budgétaire, satisfaction et capacité de mobilisation (modèle abstrait MVP).
- [ ] Groupes sociaux démographiques avec intérêts, besoins, confiance et satisfaction différenciés.
- [x] Première dynamique institutionnelle mensuelle : capacités, autonomie et légitimité réagissent progressivement à la situation politique et budgétaire (modèle MVP).
- [ ] Institutions : mécanismes détaillés de recrutement, budgets, nominations, rivalités et chaînes de commandement.
- [ ] Recrutement avec distinction entre population éligible, volontaire, sélectionnée, formée et opérationnelle.
- [ ] Ressources humaines limitées : institutions et économie se disputent la main-d'œuvre.
- [ ] Conscription, désertion et coût social des mobilisations.

**Critère de sortie :** les décisions publiques affectent différents groupes, les institutions ont des capacités limitées et la société réagit de manière différenciée.

## Phase 4 — acteur joueur et boucle politique

**But :** rendre possible une première expérience politique complète.

- [x] Première incarnation individuelle : le joueur commence comme ministre des finances d’un État déterminé et dispose d’un capital politique personnel.
- [x] Première limite d’autorité : les directives du joueur ne modifient que les finances de son propre État ; le capital politique limite leur fréquence.
- [x] Première politique exécutable : ajustement de l’enveloppe de dépenses publiques par pas de 1 point de PIB, avec coût politique et effet à la prochaine clôture mensuelle.
- [x] Première boucle de réaction politique : popularité du gouvernement, légitimité et pression de l’opposition évoluent mensuellement selon les services publics et l’équilibre budgétaire.
- [x] Première différenciation des pouvoirs selon le régime ; capacité et autonomie du gouvernement et de l’administration filtrent l’exécution des directives.
- [ ] Influence informelle, ressources et limites politiques plus complètes.
- [x] Première exécution des programmes de coalition sur la trajectoire fiscale : les objectifs de prélèvement et de dépenses publiques sont appliqués progressivement chaque mois.
- [ ] Politiques publiques étendues, budgets détaillés, nominations et directives.
- [x] Premiers acteurs collectifs organisés : services publics, organisations économiques et intérêts territoriaux ; leurs réactions alimentent popularité et pression politique.
- [x] Premiers partis politiques par État : soutien estimé, organisation, mobilisation et statut adapté au régime ; leurs rapports de force évoluent mensuellement et alimentent la pression de l’opposition.
- [x] Identités idéologiques persistantes et programmes distincts couvrant dépenses publiques, fiscalité, protection sociale, défense, régulation économique et infrastructures ; migration des anciennes sauvegardes.
- [ ] Révision stratégique des programmes selon les attentes électorales, les groupes influents et les contraintes, avec respect des convictions fondamentales (LLM événementiel + validation moteur).
- [x] Premier cycle électoral quadriennal dans les régimes pluralistes ; résultats déterministes, majorité gouvernementale et coalition.
- [ ] Mandats politiques, négociations de coalition, sondages et alternance avec conséquences sur les fonctions du joueur.
- [ ] Promesses, déclarations et crédibilité politique.
- [ ] Exécution des programmes gouvernementaux : traduction des engagements en politiques sectorielles et mesure des écarts entre promesses et résultats.
- [ ] Protestations, grèves, crises gouvernementales, répression, coups d'État et changements constitutionnels dans un modèle MVP.
- [ ] Perte de fonction/pouvoir et possibilité de continuer comme autre acteur influent.
- [x] Séparer les domaines de l'interface : économie et finances publiques dans Économie ; climat politique, groupes d'intérêt, partis, élections et coalitions dans Politique.
- [ ] Interface politique approfondie : gouvernement, programmes, agenda, événements, sondages et décisions politiques.

**Critère de sortie :** le joueur peut gouverner, rencontrer une opposition crédible, perdre le pouvoir et continuer la partie.

## Phase 5 — économie fonctionnelle et finances publiques

**But :** donner un coût réel aux décisions et une base matérielle aux États.

- [ ] Ménages, entreprises, État et banques dans un modèle économique simplifié.
- [ ] Production, ressources, consommation, importations et exportations.
- [ ] Prix, pénuries, emploi et recettes fiscales.
- [x] Premier budget public agrégé : recettes fiscales, dépenses, trésorerie et dette avec clôture mensuelle (modèle macroéconomique MVP).
- [ ] Budget détaillé par ministère, capacité d'emprunt, taux d'intérêt et arbitrages budgétaires.
- [ ] Infrastructures essentielles : énergie, eau, transport et communications.
- [ ] Entreprises privées réagissant aux prix, risques et profits plutôt qu'aux ordres politiques.
- [ ] Commerce et dépendances stratégiques entre États.

**Critère de sortie :** toute politique importante a un coût, des bénéficiaires, des perdants et des effets économiques observables.

## Phase 6 — diplomatie, sécurité et conflits

**But :** rendre les interactions internationales jouables et émergentes.

- [ ] Relations bilatérales, intérêts, confiance et objectifs.
- [ ] Négociations, accords, traités, alliances et ruptures.
- [ ] Armées, unités, commandement, recrutement, équipement et logistique MVP.
- [ ] Contrôle territorial, occupation, souveraineté et légitimité distincts.
- [ ] Conflits résolus par les capacités, le terrain, la logistique, les ressources et la volonté politique.
- [ ] Sanctions, renseignement, incertitude et désinformation en version initiale.
- [ ] Réactions autonomes des États et conséquences intérieures des guerres.

**Critère de sortie :** le joueur peut négocier, former des alliances, exercer une pression, entrer en conflit et subir les conséquences intérieures et internationales.

## Phase 7 — agents autonomes et interface d'intention

**But :** donner à Asteria son comportement stratégique distinctif sans rendre le jeu dépendant d'un LLM.

- [ ] Un agent stratégique persistant par État, avec objectifs adaptatifs et mémoire.
- [ ] IA conventionnelle pour les décisions routinières et contraintes tactiques.
- [ ] Passerelle LLM découplée des règles du moteur.
- [ ] Interprétation des intentions libres en propositions structurées et vérifiables.
- [ ] Validation systématique des propositions par le moteur.
- [ ] Fournisseurs configurables : au moins un adaptateur distant pour le MVP, puis OpenAI, Mistral, Gemini et Ollama selon disponibilité.
- [ ] Mode sans LLM, limites de coût, quotas, délais, erreurs et solution de repli.
- [ ] Historique expliquant les décisions majeures des agents.

**Critère de sortie :** le joueur peut exprimer une intention en langage naturel ; les agents prennent des décisions compréhensibles et le moteur conserve l'autorité.

## Phase 8 — MVP jouable intégré

**But :** assembler les systèmes dans une expérience complète plutôt que multiplier les prototypes isolés.

- [ ] Interface navigateur : carte, panneau politique, économie, diplomatie, population et journal.
- [ ] Interface responsive PC/mobile : navigation adaptée, interactions souris/tactile, panneaux repliables et parité fonctionnelle entre formats.
- [ ] Création de partie, sélection du personnage/scénario et paramètres initiaux.
- [ ] Ordres, notifications, pause, vitesse et progression temporelle.
- [ ] Sauvegarder, charger et reprendre une partie.
- [ ] Tutoriel léger et rapports permettant de comprendre les conséquences.
- [ ] Scénario de validation : gouverner pendant plusieurs années, gérer une crise, négocier et survivre à une alternance ou à une crise de pouvoir.
- [ ] Tests d'intégration et session de jeu complète sans intervention développeur.

**Critère de sortie MVP :** un joueur externe peut lancer une partie, comprendre ses objectifs immédiats, agir, observer les réactions du monde, rencontrer des conséquences politiques/économiques/internationales, sauvegarder et reprendre.

---

## Après le MVP — profondeur et qualité étendues

Ces éléments restent dans la vision d'Asteria, mais ne bloquent pas la première livraison jouable :

- Hydrologie avancée, bassins versants, érosion, climat dynamique et catastrophes.
- Géologie et tectonique évolutives plus réalistes.
- Démographie détaillée, santé et éducation approfondies.
- Marchés, banques, crédit, chaînes industrielles et firmes avec granularité élevée.
- Recherche et développement émergents : connaissances, matériaux, procédés, expérimentation, échec, industrialisation, brevets et espionnage.
- Médias, religion, culture, justice, corruption, lobbying et organisations internationales approfondis.
- Espionnage, opérations clandestines, guerre hybride et renseignement détaillé.
- Personnages importants avec agents spécialisés et biographies/mémoires riches.
- Modèle spatial adaptatif ou sphérique si les besoins de simulation le justifient.
- Polissage visuel, animation, performances et ergonomie avancées.

## Règles de décision pour éviter les blocages

1. Une décision d'architecture est considérée suffisamment bonne dès qu'elle permet de franchir le jalon courant sans dette structurelle dangereuse.
2. Toute fonctionnalité MVP est implémentée de bout en bout avec un niveau de détail minimal mais cohérent.
3. Toute amélioration qui n'empêche pas le jalon de fonctionner est inscrite dans « Après le MVP ».
4. On ne rouvre pas un jalon terminé sans bug bloquant, contradiction de modèle ou preuve concrète qu'il empêche un système suivant.
5. À chaque jalon : code sur `development`, tests automatisés, instructions de validation courtes, puis passage au jalon suivant dès que les critères de sortie sont satisfaits.
6. Les décisions utilisateur sont réservées aux arbitrages qui changent substantiellement le gameplay ; les détails d'implémentation relèvent de l'architecte.

## État actuel

La **Phase 0 est suffisante pour avancer** : le générateur géographique 0.4.1 reste déterministe. La **Phase 1 est engagée** : `populateWorld` dérive des zones habitables, des indicateurs d'eau douce et d'aptitude agricole, des établissements, une population initiale et plusieurs États territoriaux. Les couches de souveraineté, d'administration et de contrôle effectif sont distinctes dans le modèle, même si elles coïncident à la création. `generateStateGovernance` ajoute des régimes, six profils institutionnels et trois jalons historiques déterministes par État. Les contrats spatiaux, les potentiels de ressources et les corridors terrestres vers les capitales sont maintenant générés de façon déterministe. La présence militaire initiale est maintenant générée séparément des couches de souveraineté, administration et contrôle. Les communautés culturelles et groupes linguistiques initiaux sont générés de façon déterministe, avec répartitions démographiques par État. Une carte politique SVG et une première interface navigateur responsive permettent maintenant de sélectionner les territoires et de consulter les fiches d’État, institutions, société et défense. Le runtime temporel est présent : horloge pause/reprise/vitesse, checkpoints mensuels et annuels, file d'événements datés, journal et sauvegarde navigateur versionnée avec migration du premier format. Les premières règles métier sont maintenant branchées : croissance démographique annuelle et clôture budgétaire mensuelle (recettes fiscales, dépenses, trésorerie et dette). Les profils institutionnels sont désormais persistants et évoluent mensuellement selon la légitimité politique et la santé budgétaire. Les directives budgétaires du joueur sont maintenant filtrées par le régime et par la capacité/autonomie du gouvernement et de l’administration : une décision peut être partiellement exécutée. Les réactions politiques mensuelles sont maintenant branchées sur les résultats budgétaires et sur trois familles d’intérêts organisés par État (services publics, organisations économiques, intérêts territoriaux). Leurs préférences, leur satisfaction, leur influence et leur capacité de mobilisation évoluent et alimentent les indicateurs politiques. Un premier système de partis modélise le soutien, l’organisation et la mobilisation de trois courants par État ; leur statut tient compte du régime et leur évolution influence la pression politique. Les États pluralistes organisent désormais des élections générales tous les quatre ans ; les sièges ne sont pas encore simulés, mais le soutien estimé sert à former une coalition majoritaire dont la stabilité pèse sur l’exécution des politiques. Les mandats, négociations détaillées, sondages et conséquences d’une alternance sur la fonction du joueur restent à construire.
