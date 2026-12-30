// The API explains errors in English, for developers. These turn the
// messages a form can receive into French, and say how to fix the input
// (docs/CHARTE.md: an error says what happened and how to correct it).
// A message with no rule here is shown as the API wrote it.

export interface FieldContext {
  // Label of each field of the form, by API field name
  labels: Record<string, string>;
  // What the user typed, by field name, to count characters
  values?: Record<string, string>;
}

const plural = (count: number, word: string) =>
  `${count} ${word}${count > 1 ? "s" : ""}`;

// "«Nom» doit faire entre 2 et 64 caractères. Tu en as saisi 1 : ajoute au
// moins 1 caractère."
function lengthAdvice(length: number | undefined, min: number, max: number) {
  if (length === undefined) return "";
  if (length < min) {
    return ` Tu en as saisi ${length} : ajoute au moins ${plural(min - length, "caractère")}.`;
  }
  if (length > max) {
    return ` Tu en as saisi ${length} : retire au moins ${plural(length - max, "caractère")}.`;
  }
  return "";
}

// What to type instead of a wrong number of points
function pointsAdvice(label: string, value: string | undefined) {
  const expected = `«${label}» doit être un nombre entier de 0 à 100.`;
  const number = Number(value);
  if (!value?.trim() || Number.isNaN(number)) {
    return `${expected} Saisis un nombre, par exemple 3.`;
  }
  if (number < 0) return `${expected} Remplace ${value} par 0 ou plus.`;
  if (number > 100) return `${expected} Remplace ${value} par 100 ou moins.`;
  return `${expected} Remplace ${value.replace(".", ",")} par ${Math.floor(number)} ou ${Math.ceil(number)}.`;
}

const fieldRules: {
  pattern: RegExp;
  explain: (match: RegExpMatchArray, label: string, value?: string) => string;
}[] = [
  {
    pattern: /^\w+ must be between (\d+) and (\d+) characters$/,
    explain: ([, min, max], label, value) =>
      `«${label}» doit faire entre ${min} et ${max} caractères.` +
      lengthAdvice(value?.trim().length, Number(min), Number(max)),
  },
  {
    pattern: /^\w+ must be at most (\d+) characters$/,
    explain: ([, max], label, value) =>
      `«${label}» doit faire au plus ${max} caractères.` +
      lengthAdvice(value?.trim().length, 0, Number(max)),
  },
  {
    pattern: /^\w+ must be a valid email address/,
    explain: (_, label) =>
      `«${label}» n'est pas une adresse valide : vérifie qu'elle a la forme nom@exemple.fr.`,
  },
  {
    pattern: /^handle is already taken/,
    explain: (_, label) =>
      `«${label}» est déjà pris par un autre joueur : choisis-en un autre, par exemple en ajoutant un chiffre.`,
  },
  {
    pattern:
      /^The roster needs (?:between (\d+) and (\d+)|(\d+)) starter\(s\): it has (\d+)$/,
    explain: ([, min, max, exact, has]) =>
      `L'équipe compte ${has} titulaire${Number(has) > 1 ? "s" : ""} : il en faut ${exact ?? `de ${min} à ${max}`}. Ajoute ou retire des joueurs, ou change leur statut de titulaire.`,
  },
  {
    pattern: /^The roster allows at most (\d+) substitute\(s\): it has (\d+)$/,
    explain: ([, max, has]) =>
      `L'équipe compte ${has} remplaçant${Number(has) > 1 ? "s" : ""} : ${Number(max) ? `${max} au plus` : "ce tournoi n'en accepte pas"}. Passe des remplaçants titulaires ou retire-les.`,
  },
  {
    pattern: /^teamId is required: choose a team$/,
    explain: () => "Choisis l'équipe à inscrire.",
  },
  {
    pattern: /^teamId is not used: this is a solo tournament$/,
    explain: () => "Ce tournoi se joue en solo : inscris-toi sans équipe.",
  },
  {
    pattern: /^playerId is not used: this is a team tournament$/,
    explain: () =>
      "Ce tournoi se joue par équipes : invite une équipe, pas un joueur seul.",
  },
  {
    pattern: /^teamId and playerId cannot both be set/,
    explain: () => "Invite une équipe ou un joueur, pas les deux à la fois.",
  },
  {
    pattern: /^No (team|player) with id /,
    explain: (_, label) =>
      `«${label}» : cette entrée n'existe pas, choisis-en une dans la liste.`,
  },
  {
    pattern: /^capacity cannot be below the (\d+) place\(s\) already taken$/,
    explain: ([, taken], label) =>
      `«${label}» ne peut pas être sous ${taken} : ${Number(taken) > 1 ? "ces places sont déjà prises" : "cette place est déjà prise"}. Choisis ${taken} ou plus, ou retire des inscrits.`,
  },
  {
    pattern: /^\w+ must be between (\d+) and (\d+)$/,
    explain: ([, min, max], label) =>
      `«${label}» doit être un nombre entier de ${min} à ${max}.`,
  },
  {
    pattern: /^teamMinStarters must be at most teamMaxStarters$/,
    explain: (_, label) =>
      `«${label}» ne peut pas dépasser le maximum de titulaires : baisse-le ou monte le maximum.`,
  },
  {
    pattern: /^currentPassword is wrong/,
    explain: (_, label) =>
      `«${label}» ne correspond pas à ton mot de passe actuel : vérifie-le, majuscules comprises.`,
  },
  {
    pattern: /^password is wrong/,
    explain: (_, label) =>
      `«${label}» ne correspond pas à ton mot de passe : vérifie-le, majuscules comprises.`,
  },
  {
    pattern: /^password is required to enable the admin profile/,
    explain: (_, label) =>
      `«${label}» est obligatoire pour activer le profil administrateur.`,
  },
  {
    pattern: /^\w+ must be a string/,
    explain: (_, label) => `«${label}» est obligatoire : remplis ce champ.`,
  },
  {
    pattern: /^scheduledAt must be in the future/,
    explain: (_, label) =>
      `«${label}» doit être à venir : les pronostics se ferment à cette heure. Choisis une heure plus tardive.`,
  },
  {
    pattern: /^\w+ must be a date/,
    explain: (_, label) =>
      `«${label}» n'est pas une date valide : choisis un jour et une heure.`,
  },
  {
    pattern: /^each score must be (a whole number|0 or more)/,
    explain: () =>
      "Les scores doivent être des nombres entiers, 0 ou plus : corrige le score de chaque équipe.",
  },
  {
    pattern: /^\w+ must be (a whole number of points|0 or more|100 or less)$/,
    explain: (_, label, value) => pointsAdvice(label, value),
  },
  {
    pattern: /^(each score must be 1000 or less|score must be two scores)/,
    explain: () =>
      "Chaque score doit être un nombre entier de 0 à 1000 : remplis les deux scores, ou laisse les deux vides.",
  },
  {
    pattern: /^score cannot be a tie/,
    explain: () =>
      "Un match a toujours un vainqueur : donne deux scores différents.",
  },
  {
    pattern: /^score must give the picked team the higher score/,
    explain: () =>
      "L'équipe choisie doit avoir le plus haut score : change le score ou le vainqueur.",
  },
  {
    pattern: /^teamId must be (a valid UUID|one of the two teams)/,
    explain: () => "Choisis l'une des deux équipes du match.",
  },
  {
    pattern: /^teamId must be one of the teams/,
    explain: () => "Choisis l'une des équipes du lobby.",
  },
  {
    pattern: /^(.+) is ranked by placement: predict its winner only/,
    explain: ([, lobby]) =>
      `${lobby} se classe par places : pronostique seulement son vainqueur, sans score.`,
  },
  {
    pattern: /^placement must be between 1 and (\d+)/,
    explain: ([, count], label) =>
      `«${label}» doit être une place de 1 à ${count} : il y a ${count} équipes dans le lobby.`,
  },
  {
    pattern: /^placement (\d+) is already given to slot (\d+)/,
    explain: ([, place], label) =>
      `«${label}» : la place ${place} est déjà donnée à une autre équipe. Chaque place ne va qu'à une équipe.`,
  },
  {
    pattern: /^each placement must be a whole number/,
    explain: () => "Choisis une place pour chaque équipe du lobby.",
  },
  {
    pattern: /^(.+) has (\d+) teams: give the place of each one/,
    explain: ([, lobby, count]) =>
      `${lobby} compte ${count} équipes : donne la place de chacune.`,
  },
  {
    pattern:
      /^(.+) is a best of (\d+): enter the games won, the winner has (\d+)/,
    explain: ([, match, bestOf, needed]) =>
      `${match} se joue en BO${bestOf} : saisis les manches gagnées, le vainqueur en a ${needed} (par exemple ${needed} – ${Number(needed) - 1}).`,
  },
  {
    pattern: /^A match cannot end in a tie/,
    explain: () =>
      "Un match ne peut pas finir à égalité : saisis le score qui a départagé les équipes.",
  },
  {
    pattern: /^winnerSlot must be 1 or 2/,
    explain: () => "Choisis l'équipe qui a gagné.",
  },
  {
    pattern: /^winnerSlot must be the slot with the higher score/,
    explain: () =>
      "Le vainqueur doit avoir le plus haut score : vérifie que les scores ne sont pas inversés.",
  },
  {
    pattern: /^reason is required to correct/,
    explain: () =>
      "Ce match a déjà un résultat : explique en quelques mots pourquoi il change.",
  },
  // Pick'em questions (#145)
  {
    pattern: /^template (must be one of|cannot be resolved)/,
    explain: () =>
      "Ce tournoi ne peut pas répondre à cette question : choisis-en une autre dans la liste.",
  },
  {
    pattern: /^participantId (is required|must be a participant)/,
    explain: () => "Choisis un participant du tournoi.",
  },
  {
    pattern: /^statId (is required|must be a statistic)/,
    explain: () => "Choisis une statistique de la liste.",
  },
  {
    pattern: /^locksAt must be in the future/,
    explain: (_, label) =>
      `«${label}» est déjà passé : choisis une heure à venir, ou laisse le champ vide.`,
  },
  {
    pattern: /^locksAt must not be after the start/,
    explain: (_, label) =>
      `«${label}» doit être avant le début du premier match concerné : choisis une heure plus tôt, ou laisse le champ vide.`,
  },
  {
    pattern: /^optionIds must have exactly (\d+)/,
    explain: ([, picks]) =>
      `Choisis exactement ${plural(Number(picks), "réponse")}.`,
  },
  {
    pattern: /^optionIds must list the options/,
    explain: () => "Choisis d'abord ta réponse.",
  },
  // Games and their statistics (#74)
  {
    pattern: /^\w+ must be (\d+) characters or fewer$/,
    explain: ([, max], label, value) =>
      `«${label}» doit faire au plus ${max} caractères.` +
      lengthAdvice(value?.trim().length, 0, Number(max)),
  },
  {
    pattern: /^logoUrl must be a web address/,
    explain: (_, label) =>
      `«${label}» doit être une adresse web complète, par exemple https://exemple.fr/logo.png.`,
  },
  {
    pattern: /^(venueMode|participantKind) must be one of/,
    explain: (_, label) => `«${label}» : choisis une option de la liste.`,
  },
  {
    pattern: /^timezone must be a time zone/,
    explain: (_, label) =>
      `«${label}» n'est pas un fuseau horaire connu : choisis-en un dans la liste, par exemple Europe/Paris.`,
  },
  {
    pattern: /^venue is required for an onsite or mixed tournament/,
    explain: (_, label) =>
      `«${label}» est obligatoire pour un tournoi sur place ou mixte : indique l'adresse, ou choisis «En ligne».`,
  },
  {
    pattern: /^participantKind cannot change once someone is registered/,
    explain: (_, label) =>
      `«${label}» ne peut plus changer : des participants sont déjà inscrits. Retire-les d'abord, ou garde ce type.`,
  },
  {
    pattern: /^(kind|type|scope) must be one of/,
    explain: (_, label) => `«${label}» : choisis une option de la liste.`,
  },
  {
    pattern: /^name is already used by another game/,
    explain: () => "Un jeu porte déjà ce nom : choisis-en un autre.",
  },
  {
    pattern: /^name is already used by another statistic/,
    explain: () =>
      "Ce jeu a déjà une statistique de ce nom : choisis-en un autre.",
  },
  {
    pattern: /^options must list at least one value/,
    explain: () =>
      "Une liste de choix a besoin d'au moins une valeur : saisis-en une par ligne.",
  },
  {
    pattern: /^each option must be between (\d+) and (\d+) characters/,
    explain: ([, min, max]) =>
      `Chaque valeur de la liste doit faire entre ${min} et ${max} caractères : raccourcis les plus longues.`,
  },
  {
    pattern: /^options must have (\d+) values or fewer/,
    explain: ([, max]) =>
      `La liste a au plus ${max} valeurs : retire celles qui ne servent pas.`,
  },
  {
    pattern: /^(type|scope) cannot change: results already use/,
    explain: (_, label) =>
      `«${label}» ne peut plus changer : des résultats utilisent déjà cette statistique. Crée-en une nouvelle si besoin.`,
  },
  // Rounds and statistics of a result
  {
    pattern: /^scores must match the rounds: (\d+)-(\d+)/,
    explain: ([, first, second]) =>
      `Le score doit correspondre au détail des manches : ${first} – ${second}. Corrige le score ou les manches.`,
  },
  {
    pattern: /^round (\d+) cannot end in a tie/,
    explain: ([, round]) =>
      `La manche ${round} ne peut pas finir à égalité : saisis le score qui l'a décidée.`,
  },
  {
    pattern:
      /^round (\d+) was not played: the match was over after round (\d+)/,
    explain: ([, round, over]) =>
      `Le match était fini après la manche ${over} : vide la manche ${round}.`,
  },
  {
    pattern: /^(.+) is a best of 1: enter one round/,
    explain: ([, match]) => `${match} se joue en une seule manche.`,
  },
  {
    pattern: /^(.+) is a best of (\d+): enter \d+ rounds or fewer/,
    explain: ([, match, bestOf]) =>
      `${match} se joue en BO${bestOf} : au plus ${bestOf} manches.`,
  },
  {
    pattern: /^each round score must be/,
    explain: () =>
      "Chaque manche jouée a deux scores, des nombres entiers de 0 ou plus : remplis les deux, ou laisse la manche vide.",
  },
  {
    pattern: /^.+ must be a whole number$/,
    explain: (_, label) =>
      `«${label}» doit être un nombre entier, par exemple 12.`,
  },
  {
    pattern: /^.+ must be one of its listed values/,
    explain: (_, label) => `«${label}» : choisis une valeur de la liste.`,
  },
  {
    pattern: /^(.+ must be a player|playerId is not a player) of this match/,
    explain: (_, label) => `«${label}» : choisis un joueur du match.`,
  },
  {
    pattern: /^.+ is hidden: it is no longer recorded/,
    explain: (_, label) =>
      `«${label}» est masquée : elle n'est plus saisie. Vide ce champ.`,
  },
  {
    pattern: /^.+ is entered twice/,
    explain: (_, label) => `«${label}» est saisie deux fois.`,
  },
  {
    pattern: /^\w+ must be a valid UUID/,
    explain: (_, label) =>
      `«${label}» n'est pas valide : choisis une option de la liste.`,
  },
  // Last: the more precise "... is required to ..." rules come first
  {
    pattern: /^\w+ is required$/,
    explain: (_, label) => `«${label}» est obligatoire : remplis ce champ.`,
  },
];

export function explainFieldError(
  field: string,
  message: string,
  { labels, values = {} }: FieldContext,
): string {
  const label = labels[field] ?? field;
  // "endsAt must be after startsAt": two fields of the same form
  const after = message.match(/^(\w+) must be after (\w+)$/);
  if (after) {
    const other = labels[after[2]] ?? after[2];
    return `«${label}» doit être après «${other}» : choisis une date plus tardive.`;
  }
  for (const rule of fieldRules) {
    const match = message.match(rule.pattern);
    if (match) return rule.explain(match, label, values[field]);
  }
  return message;
}

const messageRules: [RegExp, (match: RegExpMatchArray) => string][] = [
  [
    /^This (team|player) is registered in (\d+) tournament\(s\)/,
    ([, kind, count]) =>
      `${kind === "team" ? "Cette équipe" : "Ce joueur"} est inscrit${kind === "team" ? "e" : ""} à ${plural(Number(count), "tournoi")} : retire${kind === "team" ? "-la" : "-le"} de ${Number(count) > 1 ? "ces tournois" : "ce tournoi"} avant de supprimer.`,
  ],
  [
    /^(.+) is already a member of this team$/,
    ([, handle]) => `${handle} fait déjà partie de cette équipe.`,
  ],
  [
    /^(.+) already belongs to (.+): remove them from that team first$/,
    ([, handle, team]) =>
      `${handle} fait déjà partie de ${team} : retire-le de cette équipe d'abord.`,
  ],
  [
    /^(.+) is already in this tournament$/,
    ([, team]) => `${team} est déjà inscrite à ce tournoi.`,
  ],
  [
    /^Team .+ is not in this tournament$/,
    () =>
      "Cette équipe n'est plus inscrite à ce tournoi : recharge la page pour voir la liste à jour.",
  ],
  [
    /^No tournament /,
    () =>
      "Ce tournoi n'existe plus : il a peut-être été supprimé. Retourne à la liste des tournois.",
  ],
  [
    /^This tournament is (running|finished): only a draft tournament can be/,
    ([, status]) =>
      `Ce tournoi est ${status === "running" ? "en cours" : "terminé"} : seul un brouillon peut encore changer.`,
  ],
  [
    /^(.+) has a bye: there is no result to enter$/,
    ([, match]) =>
      `${match} est un match sans adversaire : il n'a pas de résultat.`,
  ],
  [
    /^(.+) cannot be played yet: both teams are not known$/,
    ([, match]) =>
      `${match} ne peut pas encore être joué : ses deux équipes ne sont pas connues.`,
  ],
  [
    /^Only the owner of this tournament can import into it$/,
    () =>
      "Seul l'organisateur qui a créé ce tournoi peut y importer des participants.",
  ],
  [
    /^Registration is closed/,
    () =>
      "Les inscriptions sont fermées : le tournoi a commencé ou est terminé.",
  ],
  [
    /^This tournament is invite-only/,
    () =>
      "Ce tournoi est sur invitation : demande une invitation à l'organisateur, ou ouvre le lien qu'il t'a envoyé.",
  ],
  [
    /^This invitation is not valid/,
    () =>
      "Cette invitation n'est pas valable : elle a déjà servi, a été révoquée ou est faite pour quelqu'un d'autre.",
  ],
  [
    /^Only the captain registers the team$/,
    () => "Seul le capitaine peut inscrire l'équipe.",
  ],
  [
    /^Only the captain withdraws the team$/,
    () => "Seul le capitaine peut retirer l'équipe du tournoi.",
  ],
  [
    /^Only the player can withdraw their registration$/,
    () => "Seul le joueur inscrit peut retirer son inscription.",
  ],
  [
    /^(.+) was refused in this tournament: ask the organizer$/,
    ([, who]) =>
      `${who} a été refusé dans ce tournoi : demande des explications à l'organisateur.`,
  ],
  [
    /^This registration is already withdrawn or was refused$/,
    () => "Cette inscription est déjà retirée ou a été refusée.",
  ],
  [
    /^This registration was already answered$/,
    () => "Cette inscription a déjà reçu une réponse : recharge la page.",
  ],
  [
    /^This participant is already invited$/,
    () => "Ce participant a déjà une invitation en attente.",
  ],
  [
    /^This invitation was already used$/,
    () => "Cette invitation a déjà servi : elle ne peut plus être révoquée.",
  ],
  [
    /^This tournament is already published$/,
    () => "Ce tournoi est déjà publié.",
  ],
  [
    /^Create your player profile first/,
    () =>
      "Crée d'abord ton profil de joueur : ouvre « Mon espace joueur » et choisis un pseudo.",
  ],
  [
    /^You already belong to (.+): leave it first$/,
    ([, team]) =>
      `Tu fais déjà partie de ${team} : quitte cette équipe avant d'en rejoindre ou d'en créer une autre.`,
  ],
  [
    /^You are already a member of this team$/,
    () => "Tu fais déjà partie de cette équipe.",
  ],
  [
    /^Only the captain manages this team$/,
    () => "Seul le capitaine peut gérer cette équipe.",
  ],
  [
    /^Only the members of a team can open it$/,
    () => "Seuls les membres d'une équipe peuvent l'ouvrir.",
  ],
  [
    /^You already asked to join this team/,
    () =>
      "Tu as déjà demandé à rejoindre cette équipe : attends la réponse du capitaine.",
  ],
  [
    /^The captain already answered this request/,
    () =>
      "Le capitaine a déjà répondu à cette demande : elle ne peut plus être annulée.",
  ],
  [
    /^This request was already answered$/,
    () => "Cette demande a déjà reçu une réponse : recharge la page.",
  ],
  [
    /^The captain cannot be removed/,
    () =>
      "Le capitaine ne peut pas être retiré : passe d'abord le rôle de capitaine à un autre membre, ou quitte l'équipe.",
  ],
  [
    /^The captain must hand over the captain role before leaving/,
    () =>
      "Tu es capitaine : passe d'abord le rôle à un autre membre avant de quitter l'équipe.",
  ],
  [
    /^This invitation link has expired or was revoked/,
    () =>
      "Ce lien d'invitation a expiré ou a été révoqué : demande un nouveau lien au capitaine.",
  ],
  [
    /^This invitation link is unknown$/,
    () =>
      "Ce lien d'invitation est inconnu : vérifie que tu l'as copié en entier.",
  ],
  [
    /^Player (.+) is not a current member of this team$/,
    () => "Ce joueur ne fait plus partie de l'équipe : recharge la page.",
  ],
  [
    /^You already have a player profile$/,
    () =>
      "Tu as déjà un profil de joueur : recharge la page pour retrouver ton espace joueur.",
  ],
  [
    /^Your player profile is not enabled yet/,
    () =>
      "Ton profil joueur n'est pas encore activé : rejoins ou crée une équipe d'abord.",
  ],
  [
    /^An admin cannot predict on a tournament they run$/,
    () =>
      "Tu organises ce tournoi : un administrateur ne fait pas de pronostics sur un tournoi qu'il organise.",
  ],
  [
    /^This question is cancelled/,
    () => "Réponse refusée : cette question a été annulée.",
  ],
  [
    /^The time to answer this question is over$/,
    () => "Réponse refusée : l'heure limite est passée.",
  ],
  [
    /^The first match of this question has started: answers/,
    () =>
      "Réponse refusée : le premier match concerné a commencé, les réponses sont verrouillées.",
  ],
  [
    /^A match of this question is played/,
    () => "Réponse refusée : un match concerné est déjà joué.",
  ],
  [
    /^Your answer was changed at the same time/,
    () =>
      "Ta réponse a changé au même moment, dans un autre onglet peut-être : vérifie-la et réessaie.",
  ],
  [/^No question /, () => "Cette question n'existe plus : recharge la page."],
  [
    /^This question has answers/,
    () =>
      "Quelqu'un a déjà répondu à cette question : elle ne peut plus changer, seulement être annulée.",
  ],
  [
    /^This question is already asked$/,
    () => "Cette question est déjà posée dans ce tournoi.",
  ],
  [
    /^This question is already cancelled$/,
    () => "Cette question est déjà annulée.",
  ],
  [
    /^The first match of this question has started: it can/,
    () =>
      "Le premier match concerné a commencé : cette question ne peut plus être posée.",
  ],
  [
    /^(.+) is used by Pick'em questions: hide it instead of deleting it$/,
    ([, stat]) =>
      `${stat} sert à des questions Pick'em : masque-la plutôt que de la supprimer.`,
  ],
  [
    /^You already predicted (.+): change that prediction instead$/,
    ([, match]) =>
      `Tu as déjà un pronostic sur ${match} : modifie-le plutôt que d'en créer un autre.`,
  ],
  [
    /^(.+) has started: its start time can no longer change$/,
    ([, match]) =>
      `${match} a commencé : son horaire ne peut plus changer, les pronostics sont fermés.`,
  ],
  [
    /^(.+) is played: its start time can no longer change$/,
    ([, match]) => `${match} est joué : son horaire ne peut plus changer.`,
  ],
  [
    /^(.+) has a bye: it is not played, so it has no start time$/,
    ([, match]) =>
      `${match} est un match sans adversaire : il n'a pas d'horaire.`,
  ],
  [
    /^Each group needs at least 2 teams: (\d+) teams make (\d+) groups? at most/,
    ([, teams, most]) =>
      `Chaque groupe doit avoir au moins 2 équipes : avec ${teams} équipes, choisis ${most} groupe${Number(most) > 1 ? "s" : ""} au plus.`,
  ],
  [
    /^groupTeams must list every team/,
    () =>
      "Place chaque équipe dans un groupe, avec au moins 2 équipes par groupe.",
  ],
  [
    /^(\d+) teams play (\d+) rounds? at most without meeting twice/,
    ([, teams, most]) =>
      `Avec ${teams} équipes, ${most} ronde${Number(most) > 1 ? "s" : ""} au plus : au-delà, deux équipes se rencontreraient deux fois.`,
  ],
  [
    /^Round (\d+) is not finished: (\d+) match(?:es)? left to play/,
    ([, round, left]) =>
      `La ronde ${round} n'est pas terminée : encore ${left} match${Number(left) > 1 ? "s" : ""} à jouer avant d'apparier la suivante.`,
  ],
  [
    /^All (\d+) rounds are paired/,
    ([, total]) =>
      `Les ${total} rondes sont déjà générées : la phase suisse n'en a pas d'autre.`,
  ],
  [
    /^Round (\d+) cannot be paired/,
    ([, round]) =>
      `Impossible d'apparier la ronde ${round} : toutes les combinaisons restantes font se rencontrer deux équipes une deuxième fois.`,
  ],
  [
    /^Only a round robin or a Swiss stage can lead to a final bracket/,
    () =>
      "Seules les poules ou une phase suisse peuvent mener à une phase finale : leur classement désigne les qualifiés.",
  ],
  [
    /^(\d+) teams per group cannot go through: the smallest group has (\d+) teams/,
    ([, wanted, smallest]) =>
      `${wanted} qualifiés par groupe, c'est trop : le plus petit groupe n'a que ${smallest} équipes. Choisis ${smallest} qualifiés au plus.`,
  ],
  [
    /^At least 2 teams must go through to play a final bracket/,
    () =>
      "Il faut au moins 2 qualifiés pour jouer une phase finale : augmente le nombre de qualifiés par groupe.",
  ],
  [
    /^placements must list at least 2 different ranks/,
    () =>
      "Chaque tête de série de la phase finale doit être une place différente, d'un groupe qui existe et dans la limite de ses équipes.",
  ],
  [
    /^This tournament has no stage (\d+): it has (\d+)/,
    ([, stage, count]) =>
      `Ce tournoi n'a pas de phase ${stage} : il en a ${count}.`,
  ],
  [
    /^This game has (\d+) tournament\(s\)/,
    ([, count]) =>
      `Ce jeu a ${plural(Number(count), "tournoi")} : un jeu utilisé par un tournoi ne peut pas être supprimé.`,
  ],
  [
    /^(.+) is used by match results: hide it instead of deleting it$/,
    ([, stat]) =>
      `${stat} est utilisée dans des résultats : masque-la plutôt que de la supprimer, les résultats passés la gardent.`,
  ],
  [
    /^This player appears in match statistics/,
    () =>
      "Ce joueur apparaît dans les statistiques de matchs joués : il ne peut pas être supprimé.",
  ],
  [
    /^Round (\d+) is not finished: (\d+) lobb(?:y|ies) left to play/,
    ([, round, left]) =>
      `La manche ${round} n'est pas terminée : encore ${left} lobb${Number(left) > 1 ? "ies" : "y"} à jouer avant de générer la suivante.`,
  ],
  [
    /^All (\d+) rounds are made/,
    ([, total]) =>
      `Les ${total} manches sont déjà générées : la phase FFA n'en a pas d'autre.`,
  ],
  [
    /^This match is an FFA lobby/,
    () => "Ce match est un lobby FFA : saisis la place de chaque équipe.",
  ],
  [
    /^An FFA stage plays (\d+) rounds at most/,
    ([, most]) => `Une phase FFA se joue en ${most} manches au plus.`,
  ],
  [
    /^placementPoints must never grow/,
    () =>
      "Les points par place ne peuvent pas augmenter : chaque place vaut au moins autant que la suivante, par exemple 10, 7, 5.",
  ],
  [
    /^The cut after round (\d+) must keep fewer than the (\d+) teams playing it/,
    ([, round, playing]) =>
      `La coupure après la manche ${round} doit garder moins de ${playing} équipes : ${playing} la jouent.`,
  ],
  [
    /^Each cut comes after a different round, before the last one \(round (\d+)\)/,
    ([, last]) =>
      `Chaque coupure suit une manche différente, avant la dernière (manche ${last}).`,
  ],
  [
    /^Cannot reach the server/,
    () => "Le serveur ne répond pas : vérifie ta connexion et réessaie.",
  ],
];

// For errors not tied to a field (a refused deletion, a conflict)
export function explainMessage(message: string): string {
  for (const [pattern, explain] of messageRules) {
    const match = message.match(pattern);
    if (match) return explain(match);
  }
  return message;
}
