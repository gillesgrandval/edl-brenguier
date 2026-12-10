/* ------------------------------------------------------------------
   Bibliothèque de prix des ouvrages de remise en état.

   Source principale : préconisations de retenue Opéra Groupe (2025),
   prix unitaires HT. Les repères de marché
   (fourchettes publiques 2025-2026) sont indiqués pour comparaison.
   Ce sont les prix PAR DÉFAUT : la bibliothèque se modifie dans
   l'application (écran « Bibliothèque de prix », import Excel) et les
   modifications sont rangées sur l'appareil (voir db/bibliotheque.ts).
   Chaque chiffrage reste ensuite ajustable ligne par ligne.

   TVA : 10 % pour les travaux dans un logement de plus de 2 ans,
   20 % pour le nettoyage et les fournitures (comme dans les préconisations).
   « vetuste » : la part du locataire tient compte de la grille de vétusté
   (remplacement, remise en peinture) ; sinon 100 % (nettoyage, petites réparations).
   ------------------------------------------------------------------ */

export type Unite = 'u' | 'm²' | 'f' | 'ml' | 'h'

export const UNITES: Unite[] = ['u', 'm²', 'ml', 'h', 'f']
export const LIBELLE_UNITE: Record<Unite, string> = { u: 'unité (pièce)', 'm²': 'm²', ml: 'mètre linéaire', h: 'heure', f: 'forfait' }

/**
 * Coûts horaires HT de main-d'œuvre par métier : repères de départ,
 * à remplacer par les taux de vos entreprises (écran « Bibliothèque de prix »).
 */
export const TAUX_HORAIRES_DEFAUT: Record<string, number> = {
  Peintre: 45,
  Plaquiste: 45,
  Menuisier: 50,
  Carreleur: 50,
  Plombier: 55,
  Électricien: 55,
  Serrurier: 55,
  'Agent de nettoyage': 30,
  Multiservice: 42,
}

/** Décomposition d'un ouvrage : fournitures et temps de main-d'œuvre par unité. */
export interface Decomposition {
  /** Fournitures HT par unité (€). */
  fournitures: number
  /** Temps de main-d'œuvre par unité (heures). */
  heures: number
  metier: string
}

export const CATEGORIES = ['Murs, plafonds, sols', 'Menuiseries', 'Électricité', 'Plomberie, sanitaires', 'Chauffage, climatisation', 'Clés', 'Nettoyage', 'Divers'] as const

export interface Ouvrage {
  id: string
  categorie: string
  designation: string
  unite: Unite
  /** Prix unitaire HT (€). 0 = à chiffrer sur devis. */
  prixHT: number
  /** Taux de TVA (%) : 10 travaux, 20 nettoyage et fournitures. */
  tva: number
  vetuste: boolean
  source: string
  /** Repère de marché, pour comparaison (texte libre). */
  marche?: string
  /** Prix réel constaté (devis, facture d'entreprise), HT €. */
  prixReel?: number
  /** Date du prix réel (AAAA-MM-JJ). */
  prixReelDate?: string
  /** Origine du prix réel (ex. « Devis Martin peinture »). */
  prixReelSource?: string
  /** Décomposition (facultative) : le prix de référence en est alors calculé. */
  decomposition?: Decomposition
  /** false : masqué de la liste « Ajouter un ouvrage ». */
  actif?: boolean
  /** Ouvrage ajouté par l'utilisateur (absent de la bibliothèque par défaut). */
  perso?: boolean
  modifieLe?: string
}

/** Prix réel ou prix de référence : lequel les propositions utilisent. */
export type PrixUtilise = 'reference' | 'reel'

/** Prix unitaire HT d'une décomposition, au taux horaire du métier. */
export const prixDecomposition = (d: Decomposition, taux: Record<string, number>) => Math.round((d.fournitures + d.heures * (taux[d.metier] ?? 0)) * 100) / 100

/** Prix unitaire HT retenu pour une proposition. */
export const prixRetenu = (o: Ouvrage, mode: PrixUtilise): number => (mode === 'reel' && o.prixReel !== undefined && o.prixReel > 0 ? o.prixReel : o.prixHT)

const OPERA = 'Opéra Groupe 2025'

export const BIBLIOTHEQUE: Ouvrage[] = [
  // --- Murs, plafonds, sols ---
  { categorie: 'Murs, plafonds, sols', id: 'peinture-mur', designation: 'Remise en peinture murale 2 couches de finition', unite: 'm²', prixHT: 22.55, tva: 10, vetuste: true, source: OPERA, marche: '20 à 35 € TTC/m² (peinture murale standard)' },
  { categorie: 'Murs, plafonds, sols', id: 'peinture-mur-refection', designation: 'Travaux de réfection de peinture sur ancien fond plâtre', unite: 'm²', prixHT: 41.52, tva: 10, vetuste: true, source: OPERA, marche: '35 à 50 €/m² (support abîmé)' },
  { categorie: 'Murs, plafonds, sols', id: 'peinture-plafond', designation: 'Remise en peinture 2 couches de finition en plafond', unite: 'm²', prixHT: 24.68, tva: 10, vetuste: true, source: OPERA, marche: '30 à 45 €/m²' },
  { categorie: 'Murs, plafonds, sols', id: 'peinture-plafond-petit', designation: 'Remise en peinture de plafond (surface < 5 m²)', unite: 'f', prixHT: 134.15, tva: 10, vetuste: true, source: OPERA },
  { categorie: 'Murs, plafonds, sols', id: 'lessivage-mur', designation: 'Lessivage de mur (sous réserve de remise en peinture)', unite: 'm²', prixHT: 2.44, tva: 20, vetuste: false, source: OPERA },
  { categorie: 'Murs, plafonds, sols', id: 'lessivage-plafond', designation: 'Lessivage de plafond (sous réserve de remise en peinture)', unite: 'm²', prixHT: 2.84, tva: 20, vetuste: false, source: OPERA },
  { categorie: 'Murs, plafonds, sols', id: 'rebouchage-cheville', designation: 'Rebouchage de trou de cheville', unite: 'u', prixHT: 6.47, tva: 10, vetuste: false, source: OPERA, marche: '2 à 10 € par trou (enduit)' },
  { categorie: 'Murs, plafonds, sols', id: 'rebouchage-vis', designation: 'Rebouchage de trou de vis', unite: 'u', prixHT: 4.95, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Murs, plafonds, sols', id: 'lavage-sol', designation: 'Lavage de sol en carrelage', unite: 'm²', prixHT: 1.53, tva: 20, vetuste: false, source: OPERA },
  { categorie: 'Murs, plafonds, sols', id: 'sol-reparation', designation: 'Réparation de revêtement de sol (à chiffrer sur devis)', unite: 'f', prixHT: 0, tva: 10, vetuste: true, source: 'À chiffrer' },
  { categorie: 'Murs, plafonds, sols', id: 'stickers-credence', designation: 'Forfait pour enlèvement des stickers sur crédence carrelée', unite: 'f', prixHT: 52.82, tva: 20, vetuste: false, source: OPERA },
  { categorie: 'Murs, plafonds, sols', id: 'faience-reparation', designation: 'Réparation de faïence / crédence (à chiffrer sur devis)', unite: 'f', prixHT: 0, tva: 10, vetuste: true, source: 'À chiffrer' },
  // --- Menuiseries ---
  { categorie: 'Menuiseries', id: 'peinture-porte', designation: 'Travaux de réfection de peinture sur porte à 1 vantail', unite: 'u', prixHT: 84.72, tva: 10, vetuste: true, source: OPERA },
  { categorie: 'Menuiseries', id: 'eclat-porte', designation: "Réparation d'éclat(s) sur porte (masticage, ponçage, retouche de peinture)", unite: 'u', prixHT: 21.21, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Menuiseries', id: 'reparation-porte', designation: 'Réparation sur porte intérieure à 1 vantail', unite: 'u', prixHT: 41.25, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Menuiseries', id: 'nettoyage-encadrement', designation: "Nettoyage d'encadrement de porte à 1 vantail", unite: 'u', prixHT: 13.55, tva: 20, vetuste: false, source: OPERA },
  { categorie: 'Menuiseries', id: 'baguette-porte', designation: 'Recollage de baguette sur porte (sous réserve de remplacement)', unite: 'u', prixHT: 5.27, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Menuiseries', id: 'poignee-porte', designation: 'Refixation de poignée de porte (sous réserve de remplacement)', unite: 'u', prixHT: 6.71, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Menuiseries', id: 'poignee-fenetre', designation: 'Réparation sur poignée de fenêtre (sous réserve de remplacement)', unite: 'u', prixHT: 19.76, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Menuiseries', id: 'porte-placard', designation: 'Réparation sur porte de placard coulissante ou pliante', unite: 'u', prixHT: 36.42, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Menuiseries', id: 'eclat-placard', designation: 'Indemnité forfaitaire pour éclat(s) sur rayon de placard', unite: 'u', prixHT: 14.43, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Menuiseries', id: 'nettoyage-fenetre', designation: 'Nettoyage, dépoussiérage de fenêtre à 2 vantaux', unite: 'u', prixHT: 18.39, tva: 20, vetuste: false, source: OPERA },
  { categorie: 'Menuiseries', id: 'nettoyage-velux', designation: 'Nettoyage de vitrage 2 faces sur fenêtre type Vélux', unite: 'u', prixHT: 13.55, tva: 20, vetuste: false, source: OPERA },
  { categorie: 'Menuiseries', id: 'adhesif-fenetre', designation: "Nettoyage de trace(s) d'adhésif sur fenêtre PVC", unite: 'f', prixHT: 5.67, tva: 20, vetuste: false, source: OPERA },
  { categorie: 'Menuiseries', id: 'menuiserie-reparation', designation: 'Réparation de menuiserie (à chiffrer sur devis)', unite: 'f', prixHT: 0, tva: 10, vetuste: true, source: 'À chiffrer' },
  { categorie: 'Menuiseries', id: 'poutre-accroc', designation: 'Indemnité forfaitaire pour accroc sur poutre en bois', unite: 'u', prixHT: 66.89, tva: 10, vetuste: false, source: OPERA },
  // --- Électricité ---
  { categorie: 'Électricité', id: 'ampoule', designation: "Remplacement d'ampoule LED ou halogène sur plafonnier", unite: 'u', prixHT: 17.27, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Électricité', id: 'enjoliveur-prise', designation: "Fourniture et pose d'enjoliveur sur prise", unite: 'u', prixHT: 25.55, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Électricité', id: 'enjoliveur-interrupteur', designation: "Fourniture et pose d'enjoliveur sur interrupteur", unite: 'u', prixHT: 25.55, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Électricité', id: 'cache-vis', designation: 'Fourniture et pose de cache sur fixation', unite: 'u', prixHT: 10.83, tva: 10, vetuste: false, source: OPERA },
  // --- Plomberie, sanitaires ---
  { categorie: 'Plomberie, sanitaires', id: 'detartrage-cuvette', designation: 'Détartrage de cuvette WC', unite: 'u', prixHT: 12.87, tva: 20, vetuste: false, source: OPERA },
  { categorie: 'Plomberie, sanitaires', id: 'abattant', designation: "Remplacement d'abattant double série légère", unite: 'u', prixHT: 57.52, tva: 10, vetuste: true, source: OPERA },
  { categorie: 'Plomberie, sanitaires', id: 'fuite-mitigeur', designation: 'Réparation de fuite sur robinet mitigeur (sous réserve de remplacement)', unite: 'u', prixHT: 33.75, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Plomberie, sanitaires', id: 'detartrage-mitigeur', designation: 'Détartrage de robinet mitigeur', unite: 'u', prixHT: 12.87, tva: 20, vetuste: false, source: OPERA },
  { categorie: 'Plomberie, sanitaires', id: 'detartrage-cumulus', designation: 'Détartrage du groupe de sécurité du cumulus', unite: 'u', prixHT: 19.76, tva: 20, vetuste: false, source: OPERA },
  { categorie: 'Plomberie, sanitaires', id: 'rayure-evier', designation: 'Indemnité forfaitaire pour rayure(s) sur évier inox', unite: 'u', prixHT: 22.95, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Plomberie, sanitaires', id: 'meuble-indemnite', designation: 'Indemnité forfaitaire pour dégradation sur meuble (sous réserve de remplacement)', unite: 'u', prixHT: 14.43, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Plomberie, sanitaires', id: 'meuble-plaque-fond', designation: 'Remplacement de plaque de fond sur meuble', unite: 'u', prixHT: 67.31, tva: 10, vetuste: false, source: OPERA },
  { categorie: 'Plomberie, sanitaires', id: 'nettoyage-ponctuel', designation: 'Nettoyage ponctuel de trace(s)', unite: 'u', prixHT: 3.93, tva: 20, vetuste: false, source: OPERA },
  // --- Chauffage, climatisation ---
  { categorie: 'Chauffage, climatisation', id: 'entretien-clim', designation: "Entretien annuel d'appareil de climatisation", unite: 'f', prixHT: 120.91, tva: 10, vetuste: false, source: OPERA, marche: '80 à 160 € pour un monosplit (révision annuelle)' },
  { categorie: 'Chauffage, climatisation', id: 'chauffage-reparation', designation: 'Réparation d’appareil de chauffage (à chiffrer sur devis)', unite: 'f', prixHT: 0, tva: 10, vetuste: true, source: 'À chiffrer' },
  // --- Clés ---
  { categorie: 'Clés', id: 'cle-bal', designation: 'Fourniture, duplication de clé plate pour serrure de boîte aux lettres', unite: 'u', prixHT: 16.25, tva: 20, vetuste: false, source: OPERA },
  { categorie: 'Clés', id: 'cle-porte', designation: 'Fourniture, duplication de clé plate pour serrure principale', unite: 'u', prixHT: 19.92, tva: 20, vetuste: false, source: OPERA },
  { categorie: 'Clés', id: 'pile-emetteur', designation: "Fourniture et remplacement de pile pour émetteur (sous réserve de remplacement de l'émetteur)", unite: 'u', prixHT: 9.12, tva: 20, vetuste: false, source: OPERA },
  { categorie: 'Clés', id: 'badge', designation: 'Fourniture de badge ou émetteur (à chiffrer sur devis)', unite: 'u', prixHT: 0, tva: 20, vetuste: false, source: 'À chiffrer' },
  // --- Compléments (liste du cahier des charges) : prix à renseigner (devis, factures) ---
  { categorie: 'Murs, plafonds, sols', id: 'plinthe-remplacement', designation: 'Remplacement de plinthes (dépose, fourniture, pose, finition)', unite: 'ml', prixHT: 0, tva: 10, vetuste: true, source: 'À chiffrer' },
  { categorie: 'Murs, plafonds, sols', id: 'parquet-reparation', designation: 'Réparation de parquet (remplacement de lames, ponçage, vitrification)', unite: 'm²', prixHT: 0, tva: 10, vetuste: true, source: 'À chiffrer' },
  { categorie: 'Murs, plafonds, sols', id: 'carrelage-remplacement', designation: 'Remplacement de carreau(x) cassé(s) (sol ou faïence)', unite: 'u', prixHT: 0, tva: 10, vetuste: true, source: 'À chiffrer' },
  { categorie: 'Plomberie, sanitaires', id: 'robinetterie-remplacement', designation: 'Remplacement de robinetterie (fourniture et pose)', unite: 'u', prixHT: 0, tva: 10, vetuste: true, source: 'À chiffrer' },
  { categorie: 'Plomberie, sanitaires', id: 'sanitaire-reparation', designation: "Réparation d'équipement sanitaire (à chiffrer sur devis)", unite: 'f', prixHT: 0, tva: 10, vetuste: true, source: 'À chiffrer' },
  { categorie: 'Électricité', id: 'electricite-reparation', designation: "Réparation d'équipement électrique (à chiffrer sur devis)", unite: 'f', prixHT: 0, tva: 10, vetuste: true, source: 'À chiffrer' },
  { categorie: 'Divers', id: 'mobilier-remplacement', designation: 'Remplacement de mobilier (logement meublé)', unite: 'u', prixHT: 0, tva: 20, vetuste: true, source: 'À chiffrer' },
  { categorie: 'Divers', id: 'meuble-reparation', designation: 'Réparation de meuble (à chiffrer sur devis)', unite: 'u', prixHT: 0, tva: 10, vetuste: true, source: 'À chiffrer' },
  { categorie: 'Nettoyage', id: 'encombrants', designation: "Enlèvement d'encombrants et évacuation en déchetterie", unite: 'f', prixHT: 0, tva: 20, vetuste: false, source: 'À chiffrer' },
  { categorie: 'Nettoyage', id: 'nettoyage-complementaire', designation: 'Nettoyage complémentaire du logement (à l’heure)', unite: 'h', prixHT: 30, tva: 20, vetuste: false, source: "Coût horaire « Agent de nettoyage »", decomposition: { fournitures: 0, heures: 1, metier: 'Agent de nettoyage' } },
  // --- Divers ---
  { categorie: 'Divers', id: 'remise-en-etat', designation: 'Remise en état (à chiffrer sur devis)', unite: 'f', prixHT: 0, tva: 10, vetuste: true, source: 'À chiffrer' },
]

/** Ouvrage par son code ; à défaut « Remise en état (à chiffrer sur devis) ». */
export const ouvrage = (id: string, biblio: Ouvrage[] = BIBLIOTHEQUE): Ouvrage =>
  biblio.find((o) => o.id === id) ?? BIBLIOTHEQUE.find((o) => o.id === id) ?? BIBLIOTHEQUE[BIBLIOTHEQUE.length - 1]
