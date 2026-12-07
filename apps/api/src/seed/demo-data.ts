// The names of the demo, all invented (CHARTE.md): games, animal teams
// and pseudonyms, never a real game, player, team or tournament.

export interface DemoStat {
  name: string;
  type: 'number' | 'choice' | 'player';
  scope: 'round' | 'team' | 'player';
  options?: string[];
}

export interface DemoGame {
  name: string;
  description: string;
  stats: DemoStat[];
}

export const CAR_GAME: DemoGame = {
  name: 'Arène Turbo',
  description: 'Football en voitures à réaction, trois contre trois.',
  stats: [],
};

export const MOBA_GAME: DemoGame = {
  name: 'Givre et Gloire',
  description: 'Arène de stratégie, cinq contre cinq, sur des cartes gelées.',
  stats: [
    {
      name: 'Carte',
      type: 'choice',
      scope: 'round',
      options: ['Toundra', 'Fjord', 'Banquise'],
    },
    { name: 'Éliminations', type: 'number', scope: 'player' },
    { name: 'MVP', type: 'player', scope: 'round' },
  ],
};

export const BATTLE_ROYALE_GAME: DemoGame = {
  name: 'Chute Libre',
  description: 'Battle royale en escouades : la dernière équipe debout gagne.',
  stats: [],
};

// Arène Turbo: the single elimination and the Swiss tournaments
export const CAR_TEAMS = [
  'Marmottes',
  'Quokkas',
  'Faucons',
  'Lynx',
  'Castors',
  'Hérissons',
  'Loutres',
  'Blaireaux',
];

// Givre et Gloire: groups then double elimination, with players
export const MOBA_TEAMS = [
  'Ours Polaires',
  'Harfangs',
  'Phoques Gris',
  'Renards Arctiques',
  'Morses',
  'Lemmings',
  'Caribous',
  'Narvals',
];

// Five players a team: a syllable for the team, one for the player
const HANDLE_START = ['Ka', 'Mi', 'Lo', 'Zu', 'Ri', 'Ta', 'No', 'Vé'];
const HANDLE_END = ['ryn', 'zo', 'mak', 'lis', 'tor'];

export const handlesOf = (team: number) =>
  HANDLE_END.map((end) => `${HANDLE_START[team]}${end}`);

// Chute Libre: the FFA tournament
export const BATTLE_ROYALE_TEAMS = [
  'Albatros',
  'Chamois',
  'Coyotes',
  'Fennecs',
  'Geckos',
  'Ibis',
  'Mangoustes',
  'Okapis',
  'Pumas',
  'Suricates',
  'Toucans',
  'Wombats',
];

// Synthetic users who predict: no password, they cannot sign in
export const PSEUDOS = [
  'Pronostiqueur Alpaga',
  'Loutre Lucide',
  'Hibou Hardi',
  'Renard Rusé',
  'Panda Patient',
  'Gecko Malin',
  'Bison Calme',
  'Koala Vif',
  'Moineau Têtu',
  'Phoque Joyeux',
  'Tapir Sage',
  'Zèbre Zen',
];
