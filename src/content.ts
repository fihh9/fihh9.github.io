// Portfolio copy is kept here so the site can evolve without editing the layout.
export const PROFILE = {
  name: 'FIHH9',
  role: 'Developer & Builder',
  intro: 'I build things. I experiment. I turn ideas into reality.',
  about: [
    'I’m FIHH9, a developer who likes finding out what happens when you actually build the idea you can’t stop thinking about.',
    'I’m into technology, making things from scratch, and Minecraft. If you’ve got an interesting problem or something you wish existed, I’d like to work on it.',
  ],
  interests: ['Minecraft addict', 'HT3 Sword', 'Spear Mace', 'Mace', 'Building stuff', 'Technology & development'],
  contact: null as { href: string; label: string } | null,
}

export const CURRENTLY_INTO = [
  { title: 'Minecraft', category: 'Game', icon: 'cube', tone: 'mint', description: 'A Minecraft addict. One of my main gaming interests.' },
  { title: 'Minecraft PvP', category: 'Playstyle', icon: 'swords', tone: 'coral', description: 'HT3 Sword, Spear Mace, and Mace.' },
  { title: 'Development', category: 'Craft', icon: 'code', tone: 'blue', description: 'Building projects, experimenting with ideas, and creating things.' },
  { title: 'Technology', category: 'Curiosity', icon: 'chip', tone: 'purple', description: 'Exploring software, tools, programming, and interesting technology.' },
  { title: 'Building stuff', category: 'Instinct', icon: 'layers', tone: 'gold', description: 'Turning random ideas into actual projects and experiences.' },
] as const

export const BUILD_TYPES = ['Software', 'Websites', 'Applications', 'Developer tools', 'Interactive experiences', 'Experimental projects', 'Custom digital products']

export const STACK = [
  { name: 'TypeScript', detail: 'Application & scene logic', mark: 'TS' },
  { name: 'React', detail: 'Interface & components', mark: 'RE' },
  { name: 'Three.js', detail: 'Real-time 3D', mark: '3D' },
  { name: 'Vite', detail: 'Development & builds', mark: 'VI' },
]

export const OPPORTUNITIES = ['Freelance', 'Paid development', 'Collaborations', 'Custom websites', 'Software development', 'Experiments & technical challenges']
