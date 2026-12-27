// A static emoji set for the page icon picker (no network, no dependency). Names + keywords are what search matches.

export type Emoji = { char: string; name: string; keywords: string; category: string };

// [emoji, name, extra search words]
type Entry = [string, string, string?];

const GROUPS: [string, Entry[]][] = [
	[
		'Smileys',
		[
			['😀', 'grinning face', 'smile happy'],
			['😃', 'grinning face with big eyes', 'happy joy'],
			['😄', 'grinning face with smiling eyes', 'happy laugh'],
			['😁', 'beaming face', 'grin'],
			['😂', 'face with tears of joy', 'lol laugh funny'],
			['🙂', 'slightly smiling face', 'smile'],
			['🙃', 'upside-down face', 'silly'],
			['😉', 'winking face', 'wink'],
			['😊', 'smiling face with smiling eyes', 'blush'],
			['😇', 'smiling face with halo', 'angel'],
			['😍', 'smiling face with heart-eyes', 'love'],
			['🤩', 'star-struck', 'wow amazed'],
			['😘', 'face blowing a kiss', 'kiss'],
			['😋', 'face savoring food', 'yum tasty'],
			['😎', 'smiling face with sunglasses', 'cool'],
			['🤓', 'nerd face', 'geek smart'],
			['🤔', 'thinking face', 'hmm think'],
			['😐', 'neutral face', 'meh'],
			['😴', 'sleeping face', 'sleep tired zzz'],
			['😭', 'loudly crying face', 'sad cry'],
			['😡', 'enraged face', 'angry mad'],
			['😱', 'face screaming in fear', 'scared shock'],
			['🥳', 'partying face', 'celebrate party'],
			['🥺', 'pleading face', 'please'],
			['😅', 'grinning face with sweat', 'relief'],
			['🤗', 'smiling face with open hands', 'hug'],
			['🤯', 'exploding head', 'mind blown'],
			['😬', 'grimacing face', 'awkward'],
			['🙄', 'face with rolling eyes', 'eyeroll'],
			['😌', 'relieved face', 'calm'],
			['🤠', 'cowboy hat face', 'western']
		]
	],
	[
		'People',
		[
			['👍', 'thumbs up', 'yes ok approve like'],
			['👎', 'thumbs down', 'no dislike'],
			['👏', 'clapping hands', 'applause bravo'],
			['🙌', 'raising hands', 'celebrate hooray'],
			['🙏', 'folded hands', 'thanks please pray'],
			['💪', 'flexed biceps', 'strong muscle'],
			['👀', 'eyes', 'look see watch'],
			['👋', 'waving hand', 'hello bye'],
			['✍', 'writing hand', 'write'],
			['🤝', 'handshake', 'deal agreement'],
			['👤', 'bust in silhouette', 'person user'],
			['👥', 'busts in silhouette', 'people team group'],
			['🧑', 'person', 'human'],
			['👶', 'baby', 'child'],
			['🧠', 'brain', 'mind think idea']
		]
	],
	[
		'Nature',
		[
			['🐶', 'dog face', 'puppy pet'],
			['🐱', 'cat face', 'kitten pet'],
			['🐭', 'mouse face', 'rodent'],
			['🐰', 'rabbit face', 'bunny'],
			['🦊', 'fox', 'animal'],
			['🐻', 'bear', 'animal'],
			['🐼', 'panda', 'animal bear'],
			['🐨', 'koala', 'animal'],
			['🦁', 'lion', 'animal'],
			['🐯', 'tiger face', 'animal'],
			['🐸', 'frog', 'animal'],
			['🐵', 'monkey face', 'animal'],
			['🐔', 'chicken', 'bird'],
			['🐧', 'penguin', 'bird'],
			['🦉', 'owl', 'bird wise'],
			['🦋', 'butterfly', 'insect'],
			['🐝', 'honeybee', 'insect bee'],
			['🐞', 'lady beetle', 'insect ladybug bug'],
			['🐢', 'turtle', 'slow'],
			['🐙', 'octopus', 'sea'],
			['🐬', 'dolphin', 'sea'],
			['🐳', 'spouting whale', 'sea'],
			['🦄', 'unicorn', 'magic'],
			['🐉', 'dragon', 'myth'],
			['🌱', 'seedling', 'plant grow sprout'],
			['🌲', 'evergreen tree', 'pine forest'],
			['🌳', 'deciduous tree', 'forest'],
			['🌴', 'palm tree', 'tropical'],
			['🌵', 'cactus', 'desert'],
			['🌸', 'cherry blossom', 'flower spring'],
			['🌹', 'rose', 'flower'],
			['🌻', 'sunflower', 'flower'],
			['🍀', 'four leaf clover', 'luck'],
			['🍁', 'maple leaf', 'autumn fall'],
			['🌍', 'globe showing europe-africa', 'earth world'],
			['🌙', 'crescent moon', 'night'],
			['☀', 'sun', 'sunny weather'],
			['⛅', 'sun behind cloud', 'weather'],
			['🌈', 'rainbow', 'weather'],
			['❄', 'snowflake', 'winter cold'],
			['⚡', 'high voltage', 'lightning bolt energy'],
			['🌊', 'water wave', 'sea ocean'],
			['🔥', 'fire', 'hot flame lit']
		]
	],
	[
		'Food',
		[
			['🍎', 'red apple', 'fruit'],
			['🍊', 'tangerine', 'orange fruit'],
			['🍋', 'lemon', 'fruit'],
			['🍌', 'banana', 'fruit'],
			['🍉', 'watermelon', 'fruit'],
			['🍇', 'grapes', 'fruit'],
			['🍓', 'strawberry', 'fruit berry'],
			['🍒', 'cherries', 'fruit'],
			['🍑', 'peach', 'fruit'],
			['🥑', 'avocado', 'fruit'],
			['🍅', 'tomato', 'vegetable'],
			['🥕', 'carrot', 'vegetable'],
			['🌽', 'ear of corn', 'vegetable'],
			['🥦', 'broccoli', 'vegetable'],
			['🍞', 'bread', 'bakery toast'],
			['🥐', 'croissant', 'bakery'],
			['🧀', 'cheese wedge', 'dairy'],
			['🍕', 'pizza', 'food'],
			['🍔', 'hamburger', 'burger food'],
			['🍟', 'french fries', 'chips food'],
			['🌮', 'taco', 'food'],
			['🍣', 'sushi', 'food japan'],
			['🍜', 'steaming bowl', 'noodles ramen'],
			['🍰', 'shortcake', 'dessert cake'],
			['🎂', 'birthday cake', 'party dessert'],
			['🍪', 'cookie', 'dessert biscuit'],
			['🍫', 'chocolate bar', 'dessert'],
			['🍩', 'doughnut', 'dessert donut'],
			['🍦', 'soft ice cream', 'dessert'],
			['☕', 'hot beverage', 'coffee tea cup'],
			['🍵', 'teacup without handle', 'tea green'],
			['🍺', 'beer mug', 'drink'],
			['🍷', 'wine glass', 'drink'],
			['🥤', 'cup with straw', 'drink soda']
		]
	],
	[
		'Activities',
		[
			['⚽', 'soccer ball', 'football sport'],
			['🏀', 'basketball', 'sport'],
			['🏈', 'american football', 'sport'],
			['⚾', 'baseball', 'sport'],
			['🎾', 'tennis', 'sport'],
			['🏐', 'volleyball', 'sport'],
			['🏓', 'ping pong', 'table tennis sport'],
			['🎯', 'bullseye', 'target goal dart direct hit'],
			['🎮', 'video game', 'controller play'],
			['🎲', 'game die', 'dice random'],
			['🧩', 'puzzle piece', 'jigsaw'],
			['🎨', 'artist palette', 'art paint design'],
			['🎭', 'performing arts', 'theatre drama'],
			['🎬', 'clapper board', 'movie film'],
			['🎤', 'microphone', 'sing karaoke'],
			['🎧', 'headphone', 'music listen'],
			['🎵', 'musical note', 'music song'],
			['🎸', 'guitar', 'music'],
			['🎹', 'musical keyboard', 'piano music'],
			['🏆', 'trophy', 'win award'],
			['🥇', '1st place medal', 'gold first win'],
			['🏅', 'sports medal', 'award'],
			['🎉', 'party popper', 'celebrate tada'],
			['🎁', 'wrapped gift', 'present'],
			['🎈', 'balloon', 'party']
		]
	],
	[
		'Travel',
		[
			['🚗', 'automobile', 'car drive'],
			['🚕', 'taxi', 'cab'],
			['🚌', 'bus', 'transport'],
			['🚆', 'train', 'rail transport'],
			['✈', 'airplane', 'plane flight travel'],
			['🚀', 'rocket', 'launch space ship startup'],
			['🚲', 'bicycle', 'bike cycle'],
			['⛵', 'sailboat', 'boat sail'],
			['🚢', 'ship', 'boat cruise'],
			['🏠', 'house', 'home'],
			['🏡', 'house with garden', 'home'],
			['🏢', 'office building', 'work company'],
			['🏫', 'school', 'education'],
			['🏥', 'hospital', 'health'],
			['🏦', 'bank', 'money finance'],
			['🏰', 'castle', 'fort'],
			['⛰', 'mountain', 'hike'],
			['🏖', 'beach with umbrella', 'holiday vacation'],
			['🏕', 'camping', 'tent outdoors'],
			['🗺', 'world map', 'travel plan'],
			['🧭', 'compass', 'direction navigate'],
			['🌆', 'cityscape at dusk', 'city'],
			['🗽', 'statue of liberty', 'new york']
		]
	],
	[
		'Objects',
		[
			['📄', 'page facing up', 'document file paper note'],
			['📝', 'memo', 'note write pencil'],
			['📌', 'pushpin', 'pin important'],
			['📍', 'round pushpin', 'pin location'],
			['📚', 'books', 'library read study'],
			['📖', 'open book', 'read'],
			['📓', 'notebook', 'notes'],
			['📔', 'notebook with decorative cover', 'notes journal'],
			['📒', 'ledger', 'accounts'],
			['📕', 'closed book', 'read'],
			['🔖', 'bookmark', 'save'],
			['🏷', 'label', 'tag price'],
			['📎', 'paperclip', 'attach'],
			['🖇', 'linked paperclips', 'attach'],
			['✂', 'scissors', 'cut'],
			['📐', 'triangular ruler', 'measure'],
			['📏', 'straight ruler', 'measure'],
			['🗂', 'card index dividers', 'folder organise database'],
			['📁', 'file folder', 'directory'],
			['📂', 'open file folder', 'directory'],
			['🗃', 'card file box', 'archive'],
			['🗄', 'file cabinet', 'archive'],
			['📅', 'calendar', 'date schedule'],
			['📆', 'tear-off calendar', 'date schedule'],
			['🗓', 'spiral calendar', 'date schedule plan'],
			['📊', 'bar chart', 'stats report graph'],
			['📈', 'chart increasing', 'growth graph'],
			['📉', 'chart decreasing', 'decline graph'],
			['💡', 'light bulb', 'idea'],
			['🔦', 'flashlight', 'torch'],
			['🛠', 'hammer and wrench', 'tools build fix'],
			['🔧', 'wrench', 'tool fix'],
			['🔨', 'hammer', 'tool build'],
			['⚙', 'gear', 'settings cog'],
			['🔩', 'nut and bolt', 'hardware'],
			['🧪', 'test tube', 'experiment lab science'],
			['🔬', 'microscope', 'science research'],
			['🔭', 'telescope', 'space look'],
			['💻', 'laptop', 'computer code work'],
			['🖥', 'desktop computer', 'pc'],
			['⌨', 'keyboard', 'type'],
			['📱', 'mobile phone', 'smartphone'],
			['🖨', 'printer', 'print'],
			['💾', 'floppy disk', 'save'],
			['💿', 'optical disk', 'cd'],
			['📷', 'camera', 'photo'],
			['🎥', 'movie camera', 'video film'],
			['📺', 'television', 'tv'],
			['📻', 'radio', 'audio'],
			['🔋', 'battery', 'power'],
			['🔌', 'electric plug', 'power'],
			['🔑', 'key', 'password access'],
			['🔒', 'locked', 'private secure'],
			['🔓', 'unlocked', 'open'],
			['🔐', 'locked with key', 'secure'],
			['🛡', 'shield', 'security protect'],
			['💰', 'money bag', 'cash finance'],
			['💳', 'credit card', 'payment'],
			['💵', 'dollar banknote', 'money cash'],
			['💎', 'gem stone', 'diamond'],
			['⏰', 'alarm clock', 'time reminder'],
			['⌛', 'hourglass done', 'time wait'],
			['⏳', 'hourglass not done', 'time wait'],
			['🔔', 'bell', 'notification alert'],
			['📢', 'loudspeaker', 'announce'],
			['💬', 'speech balloon', 'chat comment message'],
			['💭', 'thought balloon', 'think'],
			['✉', 'envelope', 'mail letter'],
			['📧', 'e-mail', 'mail'],
			['📦', 'package', 'box parcel delivery'],
			['🧳', 'luggage', 'travel bag'],
			['🧰', 'toolbox', 'tools'],
			['🧹', 'broom', 'clean'],
			['🛒', 'shopping cart', 'buy store']
		]
	],
	[
		'Symbols',
		[
			['✅', 'check mark button', 'done complete yes todo'],
			['✔', 'check mark', 'done tick'],
			['❌', 'cross mark', 'no wrong delete'],
			['❓', 'question mark', 'help ask'],
			['❗', 'exclamation mark', 'important alert'],
			['⚠', 'warning', 'caution'],
			['🚫', 'prohibited', 'forbidden no'],
			['⭐', 'star', 'favorite favourite'],
			['🌟', 'glowing star', 'shine'],
			['✨', 'sparkles', 'new magic'],
			['💫', 'dizzy', 'star'],
			['❤', 'red heart', 'love'],
			['🧡', 'orange heart', 'love'],
			['💛', 'yellow heart', 'love'],
			['💚', 'green heart', 'love'],
			['💙', 'blue heart', 'love'],
			['💜', 'purple heart', 'love'],
			['🖤', 'black heart', 'love'],
			['💯', 'hundred points', 'perfect score'],
			['🔴', 'red circle', 'dot'],
			['🟠', 'orange circle', 'dot'],
			['🟡', 'yellow circle', 'dot'],
			['🟢', 'green circle', 'dot'],
			['🔵', 'blue circle', 'dot'],
			['🟣', 'purple circle', 'dot'],
			['⚫', 'black circle', 'dot'],
			['⚪', 'white circle', 'dot'],
			['🔶', 'large orange diamond', 'shape'],
			['➕', 'plus', 'add'],
			['➖', 'minus', 'subtract'],
			['➡', 'right arrow', 'next'],
			['⬆', 'up arrow', 'top'],
			['🔁', 'repeat button', 'loop'],
			['🔄', 'counterclockwise arrows button', 'refresh sync'],
			['♻', 'recycling symbol', 'recycle'],
			['🆕', 'new button', 'fresh'],
			['🆗', 'ok button', 'okay'],
			['ℹ', 'information', 'info']
		]
	],
	[
		'Flags',
		[
			['🏁', 'chequered flag', 'finish race'],
			['🚩', 'triangular flag', 'milestone red flag'],
			['🏳', 'white flag', 'surrender'],
			['🏴', 'black flag', 'pirate']
		]
	]
];

// Characters whose default presentation is text (U+2600 sun, U+2764 heart, ...): they get the emoji variation selector
// so they render as colour emoji. Any selector already present is normalised away first.
const NEEDS_VS16 = new Set(
	[0x270d, 0x2600, 0x2744, 0x2708, 0x26f0, 0x1f3d6, 0x1f3d5, 0x1f5fa, 0x1f3f7, 0x1f587, 0x2702, 0x1f5c2, 0x1f5c3, 0x1f5c4, 0x1f5d3, 0x1f6e0, 0x2699, 0x1f5a5, 0x2328, 0x1f5a8, 0x1f6e1, 0x2709, 0x2714, 0x26a0, 0x2764, 0x27a1, 0x2b06, 0x267b, 0x2139, 0x1f3f3].map((cp) => String.fromCodePoint(cp))
);
const VS16 = '\uFE0F';
const present = (c: string) => {
	const bare = c.replaceAll(VS16, '');
	return NEEDS_VS16.has(bare) ? bare + VS16 : bare;
};

export const EMOJI_CATEGORIES = GROUPS.map(([name]) => name);

export const EMOJIS: readonly Emoji[] = GROUPS.flatMap(([category, entries]) =>
	entries.map(([char, name, keywords]) => ({ char: present(char), name, keywords: keywords ?? '', category }))
);

/** Emoji whose name, keywords or category contains every word of `query` (case-insensitive). Empty query = all. */
export function searchEmoji(query: string): readonly Emoji[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	if (words.length === 0) return EMOJIS;
	return EMOJIS.filter((e) => {
		const hay = `${e.name} ${e.keywords} ${e.category}`.toLowerCase();
		return words.every((w) => hay.includes(w));
	});
}

/** One emoji picked at random for "Random emoji" (flags are left out: they rarely read as a page icon). */
export function randomEmoji(random: () => number = Math.random): string {
	const pool = EMOJIS.filter((e) => e.category !== 'Flags');
	return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!.char;
}
